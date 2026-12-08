-- Socle LENK OS, migration 20261113103354 (0019_client_credit_and_late_payment_terms), copiée depuis l'historique de la base BTP.
ALTER TABLE public.clients ADD COLUMN credit_limit_ttc numeric;
ALTER TABLE public.clients ADD CONSTRAINT clients_credit_limit_check CHECK (credit_limit_ttc IS NULL OR credit_limit_ttc >= 0);
ALTER TABLE public.companies ADD COLUMN late_payment_rate numeric NOT NULL DEFAULT 0;
ALTER TABLE public.companies ADD CONSTRAINT companies_late_payment_rate_check CHECK (late_payment_rate >= 0 AND late_payment_rate <= 100);
ALTER TABLE public.invoices ADD COLUMN late_payment_rate numeric NOT NULL DEFAULT 0;
ALTER TABLE public.invoices ADD CONSTRAINT invoices_late_payment_rate_check CHECK (late_payment_rate >= 0 AND late_payment_rate <= 100);
CREATE OR REPLACE FUNCTION public.snapshot_invoice_late_rate() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF OLD.issue_date IS NULL AND NEW.issue_date IS NOT NULL THEN
   SELECT c.late_payment_rate INTO NEW.late_payment_rate FROM public.companies c WHERE c.id=NEW.company_id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER a_invoice_late_rate BEFORE UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.snapshot_invoice_late_rate();
;
