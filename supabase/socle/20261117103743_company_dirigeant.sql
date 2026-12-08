-- Socle LENK OS, migration 20261117103743 (company_dirigeant), copiée depuis l'historique de la base BTP.
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS dirigeant_status text NOT NULL DEFAULT '' CHECK (dirigeant_status IN ('', 'exploitant', 'tns', 'assimile_salarie')),
  ADD COLUMN IF NOT EXISTS dirigeant_pay text NOT NULL DEFAULT '' CHECK (dirigeant_pay IN ('', 'remuneration', 'dividendes', 'les_deux', 'aucune'));
;
