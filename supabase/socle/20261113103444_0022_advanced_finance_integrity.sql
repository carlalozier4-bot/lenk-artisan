-- Socle LENK OS, migration 20261113103444 (0022_advanced_finance_integrity), copiée depuis l'historique de la base BTP.
CREATE OR REPLACE FUNCTION public.reconcile_bank(_company uuid,_transaction uuid,_invoice uuid DEFAULT NULL,_expense uuid DEFAULT NULL,_amount numeric DEFAULT 0,_key uuid DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$ DECLARE result uuid; BEGIN
 IF NOT public.can_access_company(_company,'invoices') OR NOT public.can_access_company(_company,'expenses') THEN RAISE EXCEPTION 'Accès bancaire refusé'; END IF;
 IF _key IS NULL THEN RAISE EXCEPTION 'Clé de rapprochement requise'; END IF;
 PERFORM 1 FROM public.bank_transactions WHERE company_id=_company AND id=_transaction FOR UPDATE;
 SELECT id INTO result FROM public.bank_matches WHERE company_id=_company AND request_key=_key AND transaction_id=_transaction AND invoice_id IS NOT DISTINCT FROM _invoice AND expense_id IS NOT DISTINCT FROM _expense AND amount_ttc=_amount;
 IF FOUND THEN RETURN result; END IF;
 INSERT INTO public.bank_matches(company_id,transaction_id,invoice_id,expense_id,amount_ttc,request_key) VALUES(_company,_transaction,_invoice,_expense,_amount,_key) RETURNING id INTO result; RETURN result;
END $$;
CREATE FUNCTION public.protect_financial_linked_expense() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.allowance_entries WHERE company_id=OLD.company_id AND expense_id=OLD.id) OR EXISTS(SELECT 1 FROM public.bank_matches WHERE company_id=OLD.company_id AND expense_id=OLD.id) THEN RAISE EXCEPTION 'Dépense indemnitaire ou rapprochée : montant et pièce conservés'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER protect_linked_financial_expense BEFORE UPDATE OR DELETE ON public.expenses FOR EACH ROW EXECUTE FUNCTION public.protect_financial_linked_expense();
;
