-- Socle LENK OS, migration 20261116194827 (einvoice_received), copiée depuis l'historique de la base BTP.
CREATE TABLE IF NOT EXISTS public.einvoice_received(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  provider_invoice_id text NOT NULL,
  number text NOT NULL DEFAULT '',
  supplier text NOT NULL DEFAULT '',
  supplier_siren text NOT NULL DEFAULT '',
  issue_date date,
  due_date date,
  total_ht numeric NOT NULL DEFAULT 0,
  vat_amount numeric NOT NULL DEFAULT 0,
  total_ttc numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'EUR',
  lines jsonb NOT NULL DEFAULT '[]',
  needs_review text,
  expense_id uuid,
  received_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id, provider_invoice_id)
);
ALTER TABLE public.einvoice_received ENABLE ROW LEVEL SECURITY;
CREATE POLICY einvoice_received_read ON public.einvoice_received FOR SELECT TO authenticated USING(public.can_access_company(company_id,'expenses'));
GRANT SELECT ON public.einvoice_received TO authenticated;
GRANT ALL ON public.einvoice_received TO service_role;
;
