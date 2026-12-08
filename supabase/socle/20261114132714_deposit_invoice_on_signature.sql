-- Socle LENK OS, migration 20261114132714 (deposit_invoice_on_signature), copiée depuis l'historique de la base BTP.
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS deposit_rate numeric NOT NULL DEFAULT 30;
ALTER TABLE public.companies DROP CONSTRAINT IF EXISTS companies_deposit_rate_check;
ALTER TABLE public.companies ADD CONSTRAINT companies_deposit_rate_check CHECK (deposit_rate >= 0 AND deposit_rate <= 100);

CREATE OR REPLACE FUNCTION public.create_deposit_invoice() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE co public.companies; rate numeric; vat numeric; ht numeric; vamt numeric;
BEGIN
  IF NEW.status = 'Signé' AND NEW.kind = 'Devis' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'Signé') THEN
    SELECT * INTO co FROM public.companies WHERE id = NEW.company_id;
    rate := coalesce(co.deposit_rate, 30);
    IF rate > 0 AND coalesce(NEW.total_ht,0) > 0 AND NOT EXISTS (SELECT 1 FROM public.invoices WHERE company_id = NEW.company_id AND quote_id = NEW.id AND kind = 'Acompte') THEN
      IF co.tva_regime = 'franchise' THEN vat := 0;
      ELSE
        BEGIN vat := (NEW.lines->0->>'vatRate')::numeric; EXCEPTION WHEN others THEN vat := NULL; END;
        IF vat IS NULL OR vat NOT IN (0,5.5,10,20) THEN vat := CASE WHEN co.tva_rate IN (0,5.5,10,20) THEN co.tva_rate ELSE 20 END; END IF;
      END IF;
      ht := round(NEW.total_ht * rate / 100, 2); vamt := round(ht * vat / 100, 2);
      INSERT INTO public.invoices(company_id, project_id, client_id, quote_id, name, number, kind, status, due_date, total_ht, vat_amount, total_ttc, payable_ttc, tva_rate, retention_rate, advance_ht, lines, notes, tax_mention)
      VALUES (NEW.company_id, NEW.project_id, NEW.client_id, NEW.id, 'Acompte ' || rate || ' % - ' || NEW.name, 'BROUILLON-' || upper(substr(md5(random()::text),1,12)), 'Acompte', 'Brouillon', current_date + coalesce(co.payment_delay_days,30), ht, vamt, ht + vamt, ht + vamt, vat, 0, 0,
        jsonb_build_array(jsonb_build_object('name','Acompte ' || rate || ' % sur devis ' || NEW.number || ' - ' || NEW.name,'quantity',1,'unitPrice',ht,'progress',100,'previousProgress',0,'vatRate',vat)),
        'Facture d''acompte créée automatiquement à la signature du devis ' || NEW.number || '. Vérifiez puis émettez-la.', CASE WHEN co.tva_regime = 'franchise' THEN co.franchise_mention ELSE NULL END);
    END IF;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS c_deposit_invoice_on_signature ON public.quotes;
CREATE TRIGGER c_deposit_invoice_on_signature AFTER INSERT OR UPDATE ON public.quotes FOR EACH ROW EXECUTE FUNCTION public.create_deposit_invoice();
;
