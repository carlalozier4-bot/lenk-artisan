-- Socle LENK OS, migration 20261114133158 (auto_balance_invoice_and_backfill_helper), copiée depuis l'historique de la base BTP.
CREATE OR REPLACE FUNCTION public.make_deposit_invoice(_q public.quotes) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE co public.companies; rate numeric; vat numeric; ht numeric; vamt numeric;
BEGIN
  SELECT * INTO co FROM public.companies WHERE id = _q.company_id;
  rate := coalesce(co.deposit_rate, 30);
  IF rate > 0 AND coalesce(_q.total_ht,0) > 0 AND NOT EXISTS (SELECT 1 FROM public.invoices WHERE company_id = _q.company_id AND quote_id = _q.id AND kind = 'Acompte') THEN
    IF co.tva_regime = 'franchise' THEN vat := 0;
    ELSE
      BEGIN vat := (_q.lines->0->>'vatRate')::numeric; EXCEPTION WHEN others THEN vat := NULL; END;
      IF vat IS NULL OR vat NOT IN (0,5.5,10,20) THEN vat := CASE WHEN co.tva_rate IN (0,5.5,10,20) THEN co.tva_rate ELSE 20 END; END IF;
    END IF;
    ht := round(_q.total_ht * rate / 100, 2); vamt := round(ht * vat / 100, 2);
    INSERT INTO public.invoices(company_id, project_id, client_id, quote_id, name, number, kind, status, due_date, total_ht, vat_amount, total_ttc, payable_ttc, tva_rate, retention_rate, advance_ht, lines, notes, tax_mention)
    VALUES (_q.company_id, _q.project_id, _q.client_id, _q.id, 'Acompte ' || rate || ' % - ' || _q.name, 'BROUILLON-' || upper(substr(md5(random()::text),1,12)), 'Acompte', 'Brouillon', current_date + coalesce(co.payment_delay_days,30), ht, vamt, ht + vamt, ht + vamt, vat, 0, 0,
      jsonb_build_array(jsonb_build_object('name','Acompte ' || rate || ' % sur devis ' || _q.number || ' - ' || _q.name,'quantity',1,'unitPrice',ht,'progress',100,'previousProgress',0,'vatRate',vat)),
      'Facture d''acompte créée automatiquement à la signature du devis ' || _q.number || '. Vérifiez puis émettez-la.', CASE WHEN co.tva_regime = 'franchise' THEN co.franchise_mention ELSE NULL END);
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.make_deposit_invoice(public.quotes) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_deposit_invoice() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'Signé' AND NEW.kind = 'Devis' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'Signé') THEN
    PERFORM public.make_deposit_invoice(NEW);
  END IF;
  RETURN NULL;
END $$;

-- À la réception du chantier : facture de solde automatique (brouillon) = marché signé (devis + avenants) - déjà facturé (net d'avoirs).
CREATE OR REPLACE FUNCTION public.create_balance_invoice() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE co public.companies; base public.quotes; market numeric; billed numeric; ht numeric; vat numeric; vamt numeric;
BEGIN
  IF NEW.status = 'Réceptionné' AND OLD.status IS DISTINCT FROM 'Réceptionné' THEN
    SELECT * INTO base FROM public.quotes WHERE company_id = NEW.company_id AND project_id = NEW.id AND kind = 'Devis' AND status = 'Signé' ORDER BY signed_at NULLS LAST, created_at LIMIT 1;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT * INTO co FROM public.companies WHERE id = NEW.company_id;
    SELECT coalesce(sum(total_ht),0) INTO market FROM public.quotes WHERE company_id = NEW.company_id AND project_id = NEW.id AND kind IN ('Devis','Avenant') AND status = 'Signé';
    SELECT coalesce(sum(total_ht),0) INTO billed FROM public.invoices WHERE company_id = NEW.company_id AND project_id = NEW.id AND status <> 'Annulée' AND kind <> 'Solde';
    ht := round(market - billed, 2);
    IF ht > 0.01 AND NOT EXISTS (SELECT 1 FROM public.invoices WHERE company_id = NEW.company_id AND project_id = NEW.id AND kind = 'Solde' AND status <> 'Annulée') THEN
      IF co.tva_regime = 'franchise' THEN vat := 0;
      ELSE
        BEGIN vat := (base.lines->0->>'vatRate')::numeric; EXCEPTION WHEN others THEN vat := NULL; END;
        IF vat IS NULL OR vat NOT IN (0,5.5,10,20) THEN vat := CASE WHEN co.tva_rate IN (0,5.5,10,20) THEN co.tva_rate ELSE 20 END; END IF;
      END IF;
      vamt := round(ht * vat / 100, 2);
      INSERT INTO public.invoices(company_id, project_id, client_id, quote_id, name, number, kind, status, due_date, total_ht, vat_amount, total_ttc, payable_ttc, tva_rate, retention_rate, advance_ht, lines, notes, tax_mention)
      VALUES (NEW.company_id, NEW.id, NEW.client_id, base.id, 'Solde - ' || NEW.name, 'BROUILLON-' || upper(substr(md5(random()::text),1,12)), 'Solde', 'Brouillon', current_date + coalesce(co.payment_delay_days,30), ht, vamt, ht + vamt, ht + vamt, vat, 0, 0,
        jsonb_build_array(jsonb_build_object('name','Solde du chantier ' || NEW.name || ' (marché ' || market || ' € HT, déjà facturé ' || billed || ' € HT)','quantity',1,'unitPrice',ht,'progress',100,'previousProgress',0,'vatRate',vat)),
        'Facture de solde créée automatiquement à la réception du chantier. Vérifiez puis émettez-la (ajoutez la retenue de garantie si votre contrat en prévoit une).', CASE WHEN co.tva_regime = 'franchise' THEN co.franchise_mention ELSE NULL END);
    END IF;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS c_balance_invoice_on_reception ON public.projects;
CREATE TRIGGER c_balance_invoice_on_reception AFTER UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.create_balance_invoice();
;
