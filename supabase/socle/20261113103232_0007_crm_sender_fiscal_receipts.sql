-- Socle LENK OS, migration 20261113103232 (0007_crm_sender_fiscal_receipts), copiée depuis l'historique de la base BTP.
ALTER TABLE public.clients ADD COLUMN client_type text NOT NULL DEFAULT 'particulier' CHECK (client_type IN ('particulier','professionnel','public'));
ALTER TABLE public.companies ADD COLUMN sender_name text NOT NULL DEFAULT '', ADD COLUMN sender_email_requested text NOT NULL DEFAULT '', ADD COLUMN reply_to_email text NOT NULL DEFAULT '';
CREATE TABLE public.invoice_receipts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES public.companies(id), invoice_id uuid NOT NULL, amount_ttc numeric NOT NULL CHECK(amount_ttc > 0), amount_ht numeric NOT NULL CHECK(amount_ht >= 0 AND amount_ht <= amount_ttc), received_on date NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(company_id,invoice_id) REFERENCES public.invoices(company_id,id));
GRANT SELECT,INSERT ON public.invoice_receipts TO authenticated;
GRANT ALL ON public.invoice_receipts TO service_role;
ALTER TABLE public.invoice_receipts ENABLE ROW LEVEL SECURITY;
CREATE POLICY invoice_receipts_read ON public.invoice_receipts FOR SELECT TO authenticated USING(public.can_access_company(company_id,'invoices'));
CREATE POLICY invoice_receipts_create ON public.invoice_receipts FOR INSERT TO authenticated WITH CHECK(public.can_access_company(company_id,'invoices') AND EXISTS(SELECT 1 FROM public.invoices i WHERE i.company_id=invoice_receipts.company_id AND i.id=invoice_receipts.invoice_id AND i.issue_date IS NOT NULL));
CREATE INDEX invoice_receipts_company_date ON public.invoice_receipts(company_id,received_on);
CREATE TABLE public.fiscal_declarations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES public.companies(id), month text NOT NULL CHECK(month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'), contribution_rate numeric NOT NULL CHECK(contribution_rate >= 0 AND contribution_rate <= 100), status text NOT NULL DEFAULT 'À préparer' CHECK(status IN ('À préparer','Déclaré','Payé')), created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(company_id,month));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.fiscal_declarations TO authenticated;
GRANT ALL ON public.fiscal_declarations TO service_role;
ALTER TABLE public.fiscal_declarations ENABLE ROW LEVEL SECURITY;
CREATE POLICY fiscal_declarations_owner ON public.fiscal_declarations FOR ALL TO authenticated USING(public.is_company_owner(company_id)) WITH CHECK(public.is_company_owner(company_id));
;
