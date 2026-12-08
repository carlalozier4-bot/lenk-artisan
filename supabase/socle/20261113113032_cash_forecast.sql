-- Socle LENK OS, migration 20261113113032 (cash_forecast), copiée depuis l'historique de la base BTP.
CREATE TABLE public.recurring_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  label text NOT NULL CHECK (length(trim(label)) > 0),
  monthly_amount numeric NOT NULL DEFAULT 0 CHECK (monthly_amount >= 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
CREATE INDEX recurring_charges_company_idx ON public.recurring_charges (company_id);
ALTER TABLE public.recurring_charges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recurring_charges FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recurring_charges TO authenticated;
GRANT ALL ON public.recurring_charges TO service_role;
CREATE POLICY recurring_charges_tenant ON public.recurring_charges FOR ALL TO authenticated
  USING (public.can_access_company(company_id, 'expenses'))
  WITH CHECK (public.can_access_company(company_id, 'expenses'));
COMMENT ON TABLE public.recurring_charges IS 'Charges fixes mensuelles (salaires, loyer, assurances, leasing...) servant à la prévision de trésorerie. Montants TTC décaissés.';

ALTER TABLE public.companies
  ADD COLUMN variable_outflow_30 numeric NOT NULL DEFAULT 0 CHECK (variable_outflow_30 >= 0),
  ADD COLUMN variable_outflow_60 numeric NOT NULL DEFAULT 0 CHECK (variable_outflow_60 >= 0),
  ADD COLUMN variable_outflow_90 numeric NOT NULL DEFAULT 0 CHECK (variable_outflow_90 >= 0);
COMMENT ON COLUMN public.companies.variable_outflow_30 IS 'Sorties variables prévues (matériaux, sous-traitance) sur chaque période de 30 jours.';
;
