-- Appliquée via MCP. Quota VIP inclus ramené à 2 chantiers par mois pour toutes les offres.
ALTER TABLE public.vip_plan_limits ALTER COLUMN included_chantiers SET DEFAULT 2;
UPDATE public.vip_plan_limits SET included_chantiers = 2;
