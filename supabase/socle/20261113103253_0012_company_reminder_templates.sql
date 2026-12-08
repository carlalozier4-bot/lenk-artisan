-- Socle LENK OS, migration 20261113103253 (0012_company_reminder_templates), copiée depuis l'historique de la base BTP.
ALTER TABLE public.companies ADD COLUMN reminder_templates jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(reminder_templates)='object');
COMMENT ON COLUMN public.companies.reminder_templates IS 'Owner-customized operational reminder text per -3,0,7,15 stage; no send or verification evidence.';
;
