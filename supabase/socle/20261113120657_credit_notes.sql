-- Socle LENK OS, migration 20261113120657 (credit_notes), copiée depuis l'historique de la base BTP.
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS credit_for_invoice_id uuid;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS credit_reason text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS invoices_credit_for_idx ON public.invoices(company_id, credit_for_invoice_id) WHERE credit_for_invoice_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.create_credit_note(_company uuid, _invoice uuid, _amount_ht numeric DEFAULT NULL, _reason text DEFAULT '')
RETURNS public.invoices LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE orig public.invoices; credited numeric; remaining numeric; amt numeric; seq integer; prefix text; ratio numeric; vat numeric; result public.invoices;
BEGIN
  IF NOT public.can_access_company(_company,'invoices') THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE='42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_company::text,0));
  SELECT * INTO orig FROM public.invoices WHERE company_id=_company AND id=_invoice;
  IF NOT FOUND THEN RAISE EXCEPTION 'Facture introuvable'; END IF;
  IF orig.issue_date IS NULL THEN RAISE EXCEPTION 'Seule une facture émise peut faire l’objet d’un avoir'; END IF;
  IF orig.kind='Avoir' THEN RAISE EXCEPTION 'Un avoir ne peut pas être avoiré'; END IF;
  SELECT coalesce(sum(-total_ht),0) INTO credited FROM public.invoices WHERE company_id=_company AND credit_for_invoice_id=_invoice;
  remaining := round(orig.total_ht - credited, 2);
  IF remaining <= 0 THEN RAISE EXCEPTION 'Cette facture est déjà entièrement avoirée'; END IF;
  amt := round(coalesce(_amount_ht, remaining), 2);
  IF amt <= 0 OR amt > remaining THEN RAISE EXCEPTION 'Montant d’avoir invalide (maximum % € HT)', remaining; END IF;
  ratio := CASE WHEN orig.total_ht = 0 THEN 0 ELSE amt/orig.total_ht END;
  vat := round(orig.vat_amount*ratio, 2);
  prefix := 'AV-'||to_char(CURRENT_DATE,'YYYY')||'-';
  SELECT coalesce(max(substring(number FROM length(prefix)+1)::integer),0)+1 INTO seq FROM public.invoices WHERE company_id=_company AND number LIKE prefix||'%' AND substring(number FROM length(prefix)+1) ~ '^[0-9]+$';
  INSERT INTO public.invoices(company_id,project_id,client_id,quote_id,number,name,kind,status,total_ht,tva_rate,retention_rate,prorata_rate,previous_ht,advance_ht,lines,due_date,issue_date,tax_mention,notes,vat_amount,total_ttc,payable_ttc,credit_for_invoice_id,credit_reason)
  VALUES(_company,orig.project_id,orig.client_id,orig.quote_id,prefix||lpad(seq::text,6,'0'),'Avoir sur '||orig.number,'Avoir','Émise',-amt,orig.tva_rate,0,0,0,0,
    jsonb_build_array(jsonb_build_object('name','Avoir sur facture '||orig.number||CASE WHEN _reason<>'' THEN ' — '||_reason ELSE '' END,'quantity',1,'unitPrice',-amt,'progress',100,'previousProgress',0,'vatRate',orig.tva_rate)),
    CURRENT_DATE,CURRENT_DATE,orig.tax_mention,'Avoir sur facture '||orig.number,-vat,-(amt+vat),-(amt+vat),_invoice,coalesce(_reason,''))
  RETURNING * INTO result;
  RETURN result;
END $$;
GRANT EXECUTE ON FUNCTION public.create_credit_note(uuid,uuid,numeric,text) TO authenticated;
;
