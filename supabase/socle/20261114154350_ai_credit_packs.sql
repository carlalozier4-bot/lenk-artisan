-- Socle LENK OS, migration 20261114154350 (ai_credit_packs), copiée depuis l'historique de la base BTP.
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS ai_credits integer NOT NULL DEFAULT 0 CHECK (ai_credits >= 0);

CREATE TABLE IF NOT EXISTS public.ai_credit_grants (
  stripe_session_id text PRIMARY KEY,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  pack text NOT NULL,
  credits integer NOT NULL CHECK (credits > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ai_credit_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_credit_grants FROM anon, authenticated;
GRANT SELECT, INSERT ON public.ai_credit_grants TO service_role;

-- Les crédits ne peuvent être modifiés que par le serveur (webhook Stripe) : pas par le client.
CREATE OR REPLACE FUNCTION public.protect_company_identity() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF current_user IN ('authenticated','anon') AND (
       NEW.owner_id IS DISTINCT FROM OLD.owner_id
    OR NEW.subscription_status IS DISTINCT FROM OLD.subscription_status
    OR NEW.plan IS DISTINCT FROM OLD.plan
    OR NEW.stripe_customer_id IS DISTINCT FROM OLD.stripe_customer_id
    OR NEW.stripe_subscription_id IS DISTINCT FROM OLD.stripe_subscription_id
    OR NEW.plan_since IS DISTINCT FROM OLD.plan_since
    OR NEW.commitment_ends_on IS DISTINCT FROM OLD.commitment_ends_on
    OR NEW.trial_ends_on IS DISTINCT FROM OLD.trial_ends_on
    OR NEW.ai_quota_override IS DISTINCT FROM OLD.ai_quota_override
    OR NEW.ai_credits IS DISTINCT FROM OLD.ai_credits
  ) THEN RAISE EXCEPTION 'Company owner and subscription are managed fields'; END IF;
  RETURN NEW;
END $function$;

DROP POLICY IF EXISTS companies_owner_insert ON public.companies;
CREATE POLICY companies_owner_insert ON public.companies FOR INSERT TO authenticated
WITH CHECK ((owner_id = auth.uid()) AND (subscription_status = 'trial'::text) AND (plan IS NULL) AND (stripe_customer_id IS NULL) AND (stripe_subscription_id IS NULL) AND (trial_ends_on <= (CURRENT_DATE + 14)) AND (ai_quota_override IS NULL) AND (ai_credits = 0));

-- Statut : consommation du mois, quota mensuel et crédits achetés restants.
CREATE OR REPLACE FUNCTION public.ai_quota_status(_company uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'used', (SELECT count(*) FROM public.ai_usage u WHERE u.company_id = c.id AND u.created_at >= (date_trunc('month', now() AT TIME ZONE 'Europe/Paris') AT TIME ZONE 'Europe/Paris')),
    'quota', coalesce(c.ai_quota_override,
                      (SELECT q.monthly_quota FROM public.ai_plan_quotas q WHERE q.plan = coalesce(nullif(c.plan,''),'essai')),
                      (SELECT q.monthly_quota FROM public.ai_plan_quotas q WHERE q.plan = 'essai'),
                      10),
    'credits', c.ai_credits)
  FROM public.companies c
  WHERE c.id = _company AND public.can_access_company(c.id, 'invoices')
$$;

-- Autorise une lecture : dans le quota du mois, sinon en consommant un crédit acheté (de façon atomique).
CREATE OR REPLACE FUNCTION public.ai_authorize(_company uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s jsonb; used int; quota int; got int;
BEGIN
  PERFORM 1 FROM public.companies c WHERE c.id = _company AND public.can_access_company(c.id, 'invoices') FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  s := public.ai_quota_status(_company); used := (s->>'used')::int; quota := (s->>'quota')::int;
  IF used < quota THEN RETURN s || jsonb_build_object('allowed', true, 'consumed_credit', false); END IF;
  UPDATE public.companies SET ai_credits = ai_credits - 1 WHERE id = _company AND ai_credits > 0 RETURNING ai_credits INTO got;
  IF FOUND THEN RETURN s || jsonb_build_object('allowed', true, 'consumed_credit', true, 'credits', got); END IF;
  RETURN s || jsonb_build_object('allowed', false, 'consumed_credit', false);
END $$;
REVOKE ALL ON FUNCTION public.ai_authorize(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.ai_authorize(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ai_refund_credit(_company uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.companies c SET ai_credits = ai_credits + 1 WHERE c.id = _company AND public.can_access_company(c.id, 'invoices')
$$;
REVOKE ALL ON FUNCTION public.ai_refund_credit(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.ai_refund_credit(uuid) TO authenticated, service_role;

-- Ajout de crédits après paiement (appelée par le webhook Stripe uniquement, une seule fois par session).
CREATE OR REPLACE FUNCTION public.grant_ai_credits(_company uuid, _credits integer, _pack text, _session text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.ai_credit_grants(stripe_session_id, company_id, pack, credits) VALUES (_session, _company, _pack, _credits);
  UPDATE public.companies SET ai_credits = ai_credits + _credits WHERE id = _company;
  RETURN true;
EXCEPTION WHEN unique_violation THEN RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.grant_ai_credits(uuid, integer, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_ai_credits(uuid, integer, text, text) TO service_role;
;
