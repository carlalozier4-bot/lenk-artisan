-- Appliquée via MCP (micro_activity_and_vente_ceiling) : nature de l'activité d'une micro-entreprise (services / vente / mixte)
-- et part estimée des prestations de services (activité mixte), pour suivre le bon plafond de chiffre d'affaires.
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS micro_activity text CHECK (micro_activity IN ('services','vente','mixte')),
  ADD COLUMN IF NOT EXISTS micro_services_share numeric CHECK (micro_services_share >= 0 AND micro_services_share <= 100);
INSERT INTO public.fiscal_rules (key, value, valid_from, valid_to, source, label)
SELECT 'plafond_micro_vente', 203100, '2026-01-01', '2029-01-01',
  'Service Public Entreprendre (article du 26/02/2026, arrêté du 27/01/2026, vérifié le 17/11/2026) : 203 100 € vente de marchandises et activité mixte (CA total), 2026-2028',
  'Plafond de chiffre d''affaires micro-entreprise, vente de marchandises et activité mixte (2026-2028)'
WHERE NOT EXISTS (SELECT 1 FROM public.fiscal_rules WHERE key = 'plafond_micro_vente' AND valid_from = '2026-01-01');
