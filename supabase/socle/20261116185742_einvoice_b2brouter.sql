-- Socle LENK OS, migration 20261116185742 (einvoice_b2brouter), copiée depuis l'historique de la base BTP.
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS b2brouter_account_id text;
CREATE TABLE IF NOT EXISTS public.einvoice_contacts(
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  contact_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(company_id, client_id)
);
CREATE TABLE IF NOT EXISTS public.einvoice_submissions(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL,
  provider text NOT NULL DEFAULT 'b2brouter',
  provider_invoice_id text,
  state text NOT NULL DEFAULT 'pending',
  error text,
  sent_at timestamptz,
  checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id, invoice_id)
);
ALTER TABLE public.einvoice_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.einvoice_submissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY einvoice_contacts_read ON public.einvoice_contacts FOR SELECT TO authenticated USING(public.can_access_company(company_id,'invoices'));
CREATE POLICY einvoice_submissions_read ON public.einvoice_submissions FOR SELECT TO authenticated USING(public.can_access_company(company_id,'invoices'));
GRANT SELECT ON public.einvoice_contacts, public.einvoice_submissions TO authenticated;
GRANT ALL ON public.einvoice_contacts, public.einvoice_submissions TO service_role;
;
