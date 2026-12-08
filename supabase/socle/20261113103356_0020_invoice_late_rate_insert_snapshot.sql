-- Socle LENK OS, migration 20261113103356 (0020_invoice_late_rate_insert_snapshot), copiée depuis l'historique de la base BTP.
CREATE OR REPLACE FUNCTION public.snapshot_invoice_late_rate() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP = 'INSERT' THEN
  IF NEW.issue_date IS NOT NULL THEN
   SELECT c.late_payment_rate INTO NEW.late_payment_rate FROM public.companies c WHERE c.id=NEW.company_id;
  END IF;
 ELSIF OLD.issue_date IS NULL AND NEW.issue_date IS NOT NULL THEN
  SELECT c.late_payment_rate INTO NEW.late_payment_rate FROM public.companies c WHERE c.id=NEW.company_id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER a_invoice_late_rate_insert BEFORE INSERT ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.snapshot_invoice_late_rate();
;
