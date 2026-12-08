-- Socle LENK OS, migration 20261114153100 (protect_ai_quota_override), copiée depuis l'historique de la base BTP.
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
  ) THEN RAISE EXCEPTION 'Company owner and subscription are managed fields'; END IF;
  RETURN NEW;
END $function$;

DROP POLICY IF EXISTS companies_owner_insert ON public.companies;
CREATE POLICY companies_owner_insert ON public.companies FOR INSERT TO authenticated
WITH CHECK ((owner_id = auth.uid()) AND (subscription_status = 'trial'::text) AND (plan IS NULL) AND (stripe_customer_id IS NULL) AND (stripe_subscription_id IS NULL) AND (trial_ends_on <= (CURRENT_DATE + 14)) AND (ai_quota_override IS NULL));
;
