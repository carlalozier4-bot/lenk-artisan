-- Socle LENK OS, migration 20261113104440 (0025_fiscal_rules_and_urssaf_settings), copiée depuis l'historique de la base BTP.
-- Paramètres fiscaux de l'entreprise (onglet Paramètres du Sheet : M22, M27, M28)
ALTER TABLE public.companies
  ADD COLUMN liberatory_tax boolean NOT NULL DEFAULT false,
  ADD COLUMN liberatory_rate numeric NOT NULL DEFAULT 1.7 CHECK (liberatory_rate >= 0 AND liberatory_rate <= 100),
  ADD COLUMN cfe_provision_rate numeric NOT NULL DEFAULT 1.5 CHECK (cfe_provision_rate >= 0 AND cfe_provision_rate <= 100);
COMMENT ON COLUMN public.companies.liberatory_rate IS 'Pourcentage (1.7 = 1,7 %). Taux du versement libératoire, à confirmer selon la nature de l''activité.';
COMMENT ON COLUMN public.companies.cfe_provision_rate IS 'Pourcentage du CA encaissé mis de côté pour la CFE. Estimation de lissage, pas un montant dû.';

-- Règles fiscales versionnées, communes à tous les clients, lisibles seulement
CREATE TABLE public.fiscal_rules (
  key text NOT NULL CHECK (length(trim(key)) > 0),
  value numeric NOT NULL,
  unit text NOT NULL DEFAULT 'EUR',
  valid_from date NOT NULL,
  valid_to date,
  label text NOT NULL,
  source text NOT NULL,
  PRIMARY KEY (key, valid_from),
  CHECK (valid_to IS NULL OR valid_to > valid_from)
);
ALTER TABLE public.fiscal_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fiscal_rules FROM anon, authenticated;
GRANT SELECT ON public.fiscal_rules TO authenticated;
GRANT ALL ON public.fiscal_rules TO service_role;
CREATE POLICY fiscal_rules_read ON public.fiscal_rules FOR SELECT TO authenticated USING (true);
COMMENT ON TABLE public.fiscal_rules IS 'Seuils et taux de référence, mis à jour par l''éditeur. À valider avec un expert-comptable avant diffusion.';

INSERT INTO public.fiscal_rules (key, value, unit, valid_from, valid_to, label, source) VALUES
 ('franchise_tva_services_base', 37500, 'EUR', '2026-01-01', NULL, 'Franchise en base de TVA, prestations de services : seuil de base', 'LégiFiscal ; Abby (à confirmer)'),
 ('franchise_tva_services_majore', 41250, 'EUR', '2026-01-01', NULL, 'Franchise en base de TVA, prestations de services : seuil majoré', 'LégiFiscal ; Abby (à confirmer)'),
 ('plafond_micro_services', 83600, 'EUR', '2026-01-01', '2029-01-01', 'Plafond de chiffre d''affaires micro-entreprise, prestations de services (2026-2028)', 'LégiFiscal (à confirmer)');
;
