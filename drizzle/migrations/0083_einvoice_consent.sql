-- Appliquée via MCP (2 migrations). Accord de l'artisan pour la facture électronique : journal daté, non modifiable (suppression possible avec l'entreprise).
CREATE TABLE IF NOT EXISTS public.einvoice_consents(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, version text NOT NULL, text_sha256 text NOT NULL, siren text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(), UNIQUE(company_id, version)
);
ALTER TABLE public.einvoice_consents ENABLE ROW LEVEL SECURITY;
CREATE POLICY einvoice_consents_read ON public.einvoice_consents FOR SELECT TO authenticated USING(public.can_access_company(company_id,'invoices'));
GRANT SELECT ON public.einvoice_consents TO authenticated;
GRANT ALL ON public.einvoice_consents TO service_role;
CREATE OR REPLACE FUNCTION public.einvoice_consents_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Un accord enregistré ne se modifie pas'; END $$;
CREATE TRIGGER einvoice_consents_no_change BEFORE UPDATE ON public.einvoice_consents FOR EACH ROW EXECUTE FUNCTION public.einvoice_consents_immutable();
