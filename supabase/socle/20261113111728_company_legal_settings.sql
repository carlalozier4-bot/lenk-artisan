-- Socle LENK OS, migration 20261113111728 (company_legal_settings), copiée depuis l'historique de la base BTP.
ALTER TABLE public.companies
  ADD COLUMN trades text NOT NULL DEFAULT '',
  ADD COLUMN legal_form text NOT NULL DEFAULT '',
  ADD COLUMN rcs text NOT NULL DEFAULT '',
  ADD COLUMN insurance_zone text NOT NULL DEFAULT '',
  ADD COLUMN retention_rate numeric NOT NULL DEFAULT 5 CHECK (retention_rate >= 0 AND retention_rate <= 5),
  ADD COLUMN payment_delay_days integer NOT NULL DEFAULT 30 CHECK (payment_delay_days BETWEEN 0 AND 60),
  ADD COLUMN recovery_indemnity numeric NOT NULL DEFAULT 40 CHECK (recovery_indemnity >= 0),
  ADD COLUMN franchise_mention text NOT NULL DEFAULT 'TVA non applicable, art. 293 B du CGI',
  ADD COLUMN reverse_charge_mention text NOT NULL DEFAULT 'Autoliquidation de la TVA - Art. 283-2 nonies du CGI',
  ADD COLUMN tva_regime_since date;
;
