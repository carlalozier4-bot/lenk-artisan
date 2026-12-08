-- Socle LENK OS, migration 20261114152541 (ai_monthly_quota), copiée depuis l'historique de la base BTP.
CREATE TABLE IF NOT EXISTS public.ai_plan_quotas (
  plan text PRIMARY KEY,
  monthly_quota integer NOT NULL CHECK (monthly_quota >= 0),
  label text NOT NULL DEFAULT ''
);
ALTER TABLE public.ai_plan_quotas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_plan_quotas FROM anon, authenticated;
GRANT SELECT ON public.ai_plan_quotas TO service_role;
INSERT INTO public.ai_plan_quotas(plan, monthly_quota, label) VALUES
 ('essai', 10, 'Période d''essai'),
 ('autonome', 30, 'Solution Autonome (197 €)'),
 ('visio', 60, 'Déploiement Visio (329 €)'),
 ('delegation', 300, 'Délégation Totale (168 €/mois)')
ON CONFLICT (plan) DO NOTHING;

ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS ai_quota_override integer CHECK (ai_quota_override IS NULL OR ai_quota_override >= 0);

CREATE OR REPLACE FUNCTION public.ai_quota_status(_company uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'used', (SELECT count(*) FROM public.ai_usage u WHERE u.company_id = c.id AND u.created_at >= (date_trunc('month', now() AT TIME ZONE 'Europe/Paris') AT TIME ZONE 'Europe/Paris')),
    'quota', coalesce(c.ai_quota_override,
                      (SELECT q.monthly_quota FROM public.ai_plan_quotas q WHERE q.plan = coalesce(nullif(c.plan,''),'essai')),
                      (SELECT q.monthly_quota FROM public.ai_plan_quotas q WHERE q.plan = 'essai'),
                      10))
  FROM public.companies c
  WHERE c.id = _company AND public.can_access_company(c.id, 'invoices')
$$;
REVOKE ALL ON FUNCTION public.ai_quota_status(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.ai_quota_status(uuid) TO authenticated, service_role;
;
