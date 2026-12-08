-- Socle LENK OS, migration 20261117110931 (company_has_employees), copiée depuis l'historique de la base BTP.
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS has_employees boolean;
;
