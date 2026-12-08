-- Socle LENK OS, migration 20261113103226 (0006_invoice_issue_immutability_and_numbering), copiée depuis l'historique de la base BTP.
CREATE FUNCTION public.guard_issued_invoice() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF OLD.issue_date IS NOT NULL AND (TG_OP='DELETE' OR NEW IS DISTINCT FROM OLD) THEN RAISE EXCEPTION 'Facture émise immuable : créer un avoir ou une nouvelle facture'; END IF; IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.guard_issued_invoice() FROM PUBLIC;
CREATE TRIGGER issued_invoice_immutable BEFORE UPDATE OR DELETE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.guard_issued_invoice();
CREATE FUNCTION public.issue_invoice(_company uuid,_invoice uuid) RETURNS public.invoices LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$ DECLARE result public.invoices; seq integer; prefix text; BEGIN
 IF NOT public.can_access_company(_company,'invoices') THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_company::text,0));
 SELECT * INTO result FROM public.invoices WHERE company_id=_company AND id=_invoice FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Facture introuvable'; END IF;
 IF result.issue_date IS NOT NULL THEN RETURN result; END IF;
 IF result.client_id IS NULL OR result.due_date IS NULL OR result.tax_mention='' OR jsonb_array_length(result.lines)=0 THEN RAISE EXCEPTION 'Client, échéance, mention fiscale et lignes requis'; END IF;
 IF result.due_date<CURRENT_DATE THEN RAISE EXCEPTION 'Échéance antérieure à la date d’émission'; END IF;
 prefix:='FAC-'||to_char(CURRENT_DATE,'YYYY')||'-';
 SELECT coalesce(max(substring(number FROM length(prefix)+1)::integer),0)+1 INTO seq FROM public.invoices WHERE company_id=_company AND number LIKE prefix||'%' AND substring(number FROM length(prefix)+1) ~ '^[0-9]+$';
 UPDATE public.invoices SET number=prefix||lpad(seq::text,6,'0'), issue_date=CURRENT_DATE,status='Émise' WHERE company_id=_company AND id=_invoice RETURNING * INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.issue_invoice(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.issue_invoice(uuid,uuid) TO authenticated;
;
