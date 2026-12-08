-- Facturation Stripe : offre souscrite, essai, idempotence des webhooks, garde-fou d'accès.
ALTER TABLE public.companies
  ADD COLUMN plan text CHECK (plan IN ('autonome','visio','delegation')),
  ADD COLUMN stripe_customer_id text UNIQUE,
  ADD COLUMN stripe_subscription_id text,
  ADD COLUMN plan_since timestamptz,
  ADD COLUMN commitment_ends_on date,
  ADD COLUMN trial_ends_on date NOT NULL DEFAULT (current_date + 14);
COMMENT ON COLUMN public.companies.plan IS 'Offre achetée : autonome (paiement unique), visio (paiement unique), delegation (abonnement 12 mois). Écrit uniquement par le webhook Stripe.';

-- Les colonnes de facturation ne se modifient que côté serveur (service_role), jamais par l'utilisateur.
CREATE OR REPLACE FUNCTION public.protect_company_identity() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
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
  ) THEN RAISE EXCEPTION 'Company owner and subscription are managed fields'; END IF;
  RETURN NEW;
END $$;

-- À la création, l'utilisateur ne peut ni choisir son offre ni prolonger son essai.
ALTER POLICY companies_owner_insert ON public.companies WITH CHECK (
  owner_id = auth.uid() AND subscription_status = 'trial' AND plan IS NULL
  AND stripe_customer_id IS NULL AND stripe_subscription_id IS NULL
  AND trial_ends_on <= current_date + 14
);

-- Idempotence : un événement Stripe n'est traité qu'une fois.
CREATE TABLE public.stripe_events (
  id text PRIMARY KEY,
  type text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.stripe_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stripe_events FROM anon, authenticated;
GRANT ALL ON public.stripe_events TO service_role;

-- Interrupteur de mise en vente : tant qu'il est à false, aucun accès n'est bloqué.
CREATE TABLE public.billing_config (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enforced boolean NOT NULL DEFAULT false
);
INSERT INTO public.billing_config (singleton, enforced) VALUES (true, false);
ALTER TABLE public.billing_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_config FROM anon, authenticated;
GRANT ALL ON public.billing_config TO service_role;

CREATE FUNCTION public.company_has_access(_company uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT COALESCE((SELECT enforced FROM public.billing_config LIMIT 1), false)
    OR EXISTS (SELECT 1 FROM public.companies c WHERE c.id = _company AND (
         c.subscription_status = 'active'
      OR (c.subscription_status = 'trial' AND c.trial_ends_on >= current_date)))
$$;
REVOKE ALL ON FUNCTION public.company_has_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_has_access(uuid) TO authenticated;

-- Un seul point d'application pour toutes les tables métier. L'identité de l'entreprise (resource 'company')
-- reste lisible pour pouvoir afficher la page de facturation même quand l'accès est suspendu.
CREATE OR REPLACE FUNCTION public.can_access_company(_company uuid, _resource text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (
    EXISTS(SELECT 1 FROM public.companies c WHERE c.id=_company AND c.owner_id=auth.uid())
    OR EXISTS(SELECT 1 FROM public.company_members m WHERE m.company_id=_company AND m.user_id=auth.uid() AND _resource=ANY(m.permissions))
  ) AND (_resource = 'company' OR public.company_has_access(_company))
$$;
