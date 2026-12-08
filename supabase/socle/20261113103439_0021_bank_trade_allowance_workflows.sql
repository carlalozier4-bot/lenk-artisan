-- Socle LENK OS, migration 20261113103439 (0021_bank_trade_allowance_workflows), copiée depuis l'historique de la base BTP.
CREATE TABLE public.bank_accounts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid NOT NULL REFERENCES public.companies(id),name text NOT NULL CHECK(length(trim(name))>0),opening_balance numeric(14,2) NOT NULL DEFAULT 0,opening_date date NOT NULL,UNIQUE(company_id,id));
GRANT SELECT,INSERT ON public.bank_accounts TO authenticated; GRANT ALL ON public.bank_accounts TO service_role;
ALTER TABLE public.bank_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY bank_accounts_access ON public.bank_accounts TO authenticated USING(public.can_access_company(company_id,'invoices') AND public.can_access_company(company_id,'expenses')) WITH CHECK(public.is_company_owner(company_id));
CREATE TABLE public.bank_transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid NOT NULL,account_id uuid NOT NULL,booked_on date NOT NULL,label text NOT NULL CHECK(length(trim(label))>0),amount_ttc numeric(14,2) NOT NULL CHECK(amount_ttc<>0),external_key text NOT NULL CHECK(length(external_key)>0),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(company_id,id),UNIQUE(company_id,account_id,external_key),FOREIGN KEY(company_id,account_id) REFERENCES public.bank_accounts(company_id,id));
GRANT SELECT,INSERT ON public.bank_transactions TO authenticated; GRANT ALL ON public.bank_transactions TO service_role;
ALTER TABLE public.bank_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY bank_transactions_access ON public.bank_transactions TO authenticated USING(public.can_access_company(company_id,'invoices') AND public.can_access_company(company_id,'expenses')) WITH CHECK(public.can_access_company(company_id,'invoices') AND public.can_access_company(company_id,'expenses'));
CREATE FUNCTION public.validate_bank_transaction() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF NOT EXISTS(SELECT 1 FROM public.bank_accounts a WHERE a.company_id=NEW.company_id AND a.id=NEW.account_id AND NEW.booked_on>=a.opening_date) OR NEW.booked_on>CURRENT_DATE THEN RAISE EXCEPTION 'Date bancaire hors période du compte'; END IF; RETURN NEW; END $$;
CREATE TRIGGER bank_transaction_date BEFORE INSERT ON public.bank_transactions FOR EACH ROW EXECUTE FUNCTION public.validate_bank_transaction();
CREATE TABLE public.bank_matches(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid NOT NULL,transaction_id uuid NOT NULL,invoice_id uuid,expense_id uuid,receipt_id uuid,amount_ttc numeric(14,2) NOT NULL CHECK(amount_ttc>0),request_key uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),CHECK((invoice_id IS NOT NULL AND expense_id IS NULL) OR (invoice_id IS NULL AND expense_id IS NOT NULL)),UNIQUE(company_id,request_key),FOREIGN KEY(company_id,transaction_id) REFERENCES public.bank_transactions(company_id,id),FOREIGN KEY(company_id,invoice_id) REFERENCES public.invoices(company_id,id),FOREIGN KEY(company_id,expense_id) REFERENCES public.expenses(company_id,id),FOREIGN KEY(receipt_id) REFERENCES public.invoice_receipts(id));
GRANT SELECT,INSERT ON public.bank_matches TO authenticated; GRANT ALL ON public.bank_matches TO service_role;
ALTER TABLE public.bank_matches ENABLE ROW LEVEL SECURITY;
CREATE POLICY bank_matches_access ON public.bank_matches TO authenticated USING(public.can_access_company(company_id,'invoices') AND public.can_access_company(company_id,'expenses')) WITH CHECK(public.can_access_company(company_id,'invoices') AND public.can_access_company(company_id,'expenses'));
CREATE FUNCTION public.validate_bank_match() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$ DECLARE movement public.bank_transactions; expense public.expenses; invoice public.invoices; used numeric; payable numeric; receipt uuid; existing public.bank_matches; BEGIN
 SELECT * INTO existing FROM public.bank_matches WHERE company_id=NEW.company_id AND request_key=NEW.request_key;
 IF FOUND THEN IF existing.transaction_id=NEW.transaction_id AND existing.invoice_id IS NOT DISTINCT FROM NEW.invoice_id AND existing.expense_id IS NOT DISTINCT FROM NEW.expense_id AND existing.amount_ttc=NEW.amount_ttc THEN RETURN NULL; ELSE RAISE EXCEPTION 'Clé de rapprochement réutilisée avec des données différentes'; END IF; END IF;
 SELECT * INTO movement FROM public.bank_transactions WHERE company_id=NEW.company_id AND id=NEW.transaction_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Mouvement bancaire inaccessible'; END IF;
 SELECT coalesce(sum(amount_ttc),0) INTO used FROM public.bank_matches WHERE company_id=NEW.company_id AND transaction_id=NEW.transaction_id;
 IF used+NEW.amount_ttc>abs(movement.amount_ttc) THEN RAISE EXCEPTION 'Rapprochement supérieur au mouvement bancaire'; END IF;
 IF movement.amount_ttc>0 AND NEW.invoice_id IS NOT NULL THEN
  SELECT * INTO invoice FROM public.invoices WHERE company_id=NEW.company_id AND id=NEW.invoice_id FOR UPDATE;
  IF NOT FOUND OR invoice.issue_date IS NULL OR invoice.status IN ('Annulée','Payée') OR invoice.payable_ttc<=0 THEN RAISE EXCEPTION 'Facture non rapprochable'; END IF;
  INSERT INTO public.invoice_receipts(company_id,invoice_id,amount_ttc,amount_ht,received_on) VALUES(NEW.company_id,NEW.invoice_id,NEW.amount_ttc,round(NEW.amount_ttc*greatest(invoice.total_ht-invoice.retention_rate*invoice.total_ht/100-invoice.prorata_rate*invoice.total_ht/100-invoice.advance_ht,0)/invoice.payable_ttc,2),movement.booked_on) RETURNING id INTO receipt;
  NEW.receipt_id=receipt;
 ELSIF movement.amount_ttc<0 AND NEW.expense_id IS NOT NULL THEN
  SELECT * INTO expense FROM public.expenses WHERE company_id=NEW.company_id AND id=NEW.expense_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Dépense inaccessible'; END IF;
  payable=round(expense.amount_ht*(1+expense.tva_rate/100),2);
  SELECT coalesce(sum(amount_ttc),0) INTO used FROM public.bank_matches WHERE company_id=NEW.company_id AND expense_id=NEW.expense_id;
  IF used+NEW.amount_ttc>payable THEN RAISE EXCEPTION 'Règlement supérieur à la dépense TTC'; END IF;
  NEW.receipt_id=NULL;
 ELSE RAISE EXCEPTION 'Un crédit rapproche une facture, un débit une dépense'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER bank_match_validation BEFORE INSERT ON public.bank_matches FOR EACH ROW EXECUTE FUNCTION public.validate_bank_match();
CREATE FUNCTION public.reconcile_bank(_company uuid,_transaction uuid,_invoice uuid,_expense uuid,_amount numeric,_key uuid) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$ DECLARE result uuid; BEGIN
 IF NOT public.can_access_company(_company,'invoices') OR NOT public.can_access_company(_company,'expenses') THEN RAISE EXCEPTION 'Accès bancaire refusé'; END IF;
 PERFORM 1 FROM public.bank_transactions WHERE company_id=_company AND id=_transaction FOR UPDATE;
 SELECT id INTO result FROM public.bank_matches WHERE company_id=_company AND request_key=_key AND transaction_id=_transaction AND invoice_id IS NOT DISTINCT FROM _invoice AND expense_id IS NOT DISTINCT FROM _expense AND amount_ttc=_amount;
 IF FOUND THEN RETURN result; END IF;
 INSERT INTO public.bank_matches(company_id,transaction_id,invoice_id,expense_id,amount_ttc,request_key) VALUES(_company,_transaction,_invoice,_expense,_amount,_key) RETURNING id INTO result; RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.reconcile_bank(uuid,uuid,uuid,uuid,numeric,uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.reconcile_bank(uuid,uuid,uuid,uuid,numeric,uuid) TO authenticated,service_role;
CREATE TABLE public.company_trades(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid NOT NULL REFERENCES public.companies(id),name text NOT NULL CHECK(length(trim(name))>0),UNIQUE(company_id,id),UNIQUE(company_id,name));
GRANT SELECT,INSERT ON public.company_trades TO authenticated; GRANT ALL ON public.company_trades TO service_role;
ALTER TABLE public.company_trades ENABLE ROW LEVEL SECURITY;
CREATE POLICY trades_read ON public.company_trades FOR SELECT TO authenticated USING(public.can_access_company(company_id,'projects'));
CREATE POLICY trades_add ON public.company_trades FOR INSERT TO authenticated WITH CHECK(public.is_company_owner(company_id));
CREATE TABLE public.trade_assignments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid NOT NULL,trade_id uuid NOT NULL,source_type text NOT NULL CHECK(source_type IN ('expense','timesheet','invoice')),source_id uuid NOT NULL,UNIQUE(company_id,source_type,source_id),FOREIGN KEY(company_id,trade_id) REFERENCES public.company_trades(company_id,id));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.trade_assignments TO authenticated; GRANT ALL ON public.trade_assignments TO service_role;
ALTER TABLE public.trade_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY trade_assignments_access ON public.trade_assignments TO authenticated USING(public.can_access_company(company_id,CASE source_type WHEN 'expense' THEN 'expenses' WHEN 'timesheet' THEN 'timesheets' ELSE 'invoices' END)) WITH CHECK(public.can_access_company(company_id,CASE source_type WHEN 'expense' THEN 'expenses' WHEN 'timesheet' THEN 'timesheets' ELSE 'invoices' END));
CREATE FUNCTION public.validate_trade_assignment() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF (NEW.source_type='expense' AND NOT EXISTS(SELECT 1 FROM public.expenses WHERE company_id=NEW.company_id AND id=NEW.source_id)) OR (NEW.source_type='timesheet' AND NOT EXISTS(SELECT 1 FROM public.timesheets WHERE company_id=NEW.company_id AND id=NEW.source_id)) OR (NEW.source_type='invoice' AND NOT EXISTS(SELECT 1 FROM public.invoices WHERE company_id=NEW.company_id AND id=NEW.source_id)) THEN RAISE EXCEPTION 'Source analytique inaccessible'; END IF; RETURN NEW; END $$;
CREATE TRIGGER trade_source_scope BEFORE INSERT OR UPDATE ON public.trade_assignments FOR EACH ROW EXECUTE FUNCTION public.validate_trade_assignment();
CREATE TABLE public.allowance_rates(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid NOT NULL REFERENCES public.companies(id),zone integer NOT NULL CHECK(zone BETWEEN 1 AND 5),effective_from date NOT NULL,meal numeric(12,2) NOT NULL CHECK(meal>=0),transport numeric(12,2) NOT NULL CHECK(transport>=0),travel numeric(12,2) NOT NULL CHECK(travel>=0),reference text NOT NULL DEFAULT '',UNIQUE(company_id,id),UNIQUE(company_id,zone,effective_from));
GRANT SELECT,INSERT ON public.allowance_rates TO authenticated; GRANT ALL ON public.allowance_rates TO service_role;
ALTER TABLE public.allowance_rates ENABLE ROW LEVEL SECURITY;
CREATE POLICY allowance_rates_read ON public.allowance_rates FOR SELECT TO authenticated USING(public.can_access_company(company_id,'timesheets'));
CREATE POLICY allowance_rates_add ON public.allowance_rates FOR INSERT TO authenticated WITH CHECK(public.is_company_owner(company_id));
CREATE TABLE public.allowance_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid NOT NULL,employee_id uuid NOT NULL,project_id uuid NOT NULL,rate_id uuid NOT NULL,worked_on date NOT NULL,meal_amount numeric(12,2) NOT NULL CHECK(meal_amount>=0),transport_amount numeric(12,2) NOT NULL CHECK(transport_amount>=0),travel_amount numeric(12,2) NOT NULL CHECK(travel_amount>=0),expense_id uuid NOT NULL,UNIQUE(company_id,employee_id,worked_on),FOREIGN KEY(company_id,employee_id) REFERENCES public.employees(company_id,id),FOREIGN KEY(company_id,project_id) REFERENCES public.projects(company_id,id),FOREIGN KEY(company_id,rate_id) REFERENCES public.allowance_rates(company_id,id),FOREIGN KEY(company_id,expense_id) REFERENCES public.expenses(company_id,id));
GRANT SELECT,INSERT ON public.allowance_entries TO authenticated; GRANT ALL ON public.allowance_entries TO service_role;
ALTER TABLE public.allowance_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY allowance_entries_access ON public.allowance_entries TO authenticated USING(public.can_access_company(company_id,'timesheets') AND public.can_access_company(company_id,'expenses')) WITH CHECK(public.can_access_company(company_id,'timesheets') AND public.can_access_company(company_id,'expenses'));
CREATE FUNCTION public.validate_allowance_entry() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ DECLARE r public.allowance_rates; x public.expenses; BEGIN
 SELECT * INTO r FROM public.allowance_rates WHERE company_id=NEW.company_id AND id=NEW.rate_id;
 IF NOT FOUND OR r.effective_from>NEW.worked_on OR NEW.worked_on>CURRENT_DATE OR EXISTS(SELECT 1 FROM public.allowance_rates WHERE company_id=NEW.company_id AND zone=r.zone AND effective_from<=NEW.worked_on AND effective_from>r.effective_from) THEN RAISE EXCEPTION 'Barème non applicable à la journée'; END IF;
 IF NEW.meal_amount NOT IN (0,r.meal) OR NEW.transport_amount NOT IN (0,r.transport) OR NEW.travel_amount NOT IN (0,r.travel) THEN RAISE EXCEPTION 'Montant différent du barème'; END IF;
 SELECT * INTO x FROM public.expenses WHERE company_id=NEW.company_id AND id=NEW.expense_id;
 IF NOT FOUND OR x.project_id IS DISTINCT FROM NEW.project_id OR x.amount_ht<>NEW.meal_amount+NEW.transport_amount+NEW.travel_amount OR x.category<>'Indemnités' OR x.tva_rate<>0 OR x.spent_on<>NEW.worked_on THEN RAISE EXCEPTION 'Dépense indemnitaire incohérente'; END IF; RETURN NEW; END $$;
CREATE TRIGGER allowance_entry_validation BEFORE INSERT ON public.allowance_entries FOR EACH ROW EXECUTE FUNCTION public.validate_allowance_entry();
CREATE FUNCTION public.record_allowance(_company uuid,_employee uuid,_project uuid,_date date,_zone integer,_meal boolean,_transport boolean,_travel boolean) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$ DECLARE r public.allowance_rates; expense uuid; result uuid; m numeric; t numeric; v numeric; BEGIN
 IF NOT public.can_access_company(_company,'timesheets') OR NOT public.can_access_company(_company,'expenses') THEN RAISE EXCEPTION 'Accès aux indemnités refusé'; END IF;
 SELECT * INTO r FROM public.allowance_rates WHERE company_id=_company AND zone=_zone AND effective_from<=_date ORDER BY effective_from DESC LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'Aucun barème applicable : saisir vos montants'; END IF;
 m=CASE WHEN _meal THEN r.meal ELSE 0 END; t=CASE WHEN _transport THEN r.transport ELSE 0 END; v=CASE WHEN _travel THEN r.travel ELSE 0 END;
 IF m+t+v<=0 THEN RAISE EXCEPTION 'Aucune indemnité sélectionnée ou barème nul'; END IF;
 INSERT INTO public.expenses(company_id,project_id,name,category,amount_ht,tva_rate,spent_on,notes) VALUES(_company,_project,'Indemnités du '||_date,'Indemnités',m+t+v,0,_date,'Barème saisi : '||r.reference) RETURNING id INTO expense;
 INSERT INTO public.allowance_entries(company_id,employee_id,project_id,rate_id,worked_on,meal_amount,transport_amount,travel_amount,expense_id) VALUES(_company,_employee,_project,r.id,_date,m,t,v,expense) RETURNING id INTO result; RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.record_allowance(uuid,uuid,uuid,date,integer,boolean,boolean,boolean) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.record_allowance(uuid,uuid,uuid,date,integer,boolean,boolean,boolean) TO authenticated,service_role;
CREATE VIEW public.project_cost_events WITH(security_invoker=true) AS
SELECT e.company_id,e.id AS source_id,'expense'::text AS source_type,e.project_id,e.name,e.spent_on AS event_date,e.category,e.amount_ht AS cost_ht FROM public.expenses e WHERE e.timesheet_id IS NULL
UNION ALL SELECT t.company_id,t.id,'timesheet',t.project_id,t.name,t.entry_date,'Main-d’œuvre',round((CASE WHEN t.cost_pay_mode='daily' THEN t.days ELSE t.hours END)*coalesce(t.cost_employer_rate,0),2) FROM public.timesheets t;
GRANT SELECT ON public.project_cost_events TO authenticated,service_role; REVOKE ALL ON public.project_cost_events FROM anon;
CREATE VIEW public.trade_profitability WITH(security_invoker=true) AS
WITH events AS(SELECT company_id,source_type,source_id,project_id,event_date,cost_ht,0::numeric AS revenue_ht FROM public.project_cost_events UNION ALL SELECT company_id,'invoice',id,project_id,issue_date,0,total_ht FROM public.invoices WHERE issue_date IS NOT NULL AND status<>'Annulée')
SELECT e.company_id,e.project_id,a.trade_id,coalesce(t.name,'Non affecté') AS trade_name,sum(e.cost_ht) AS cost_ht,sum(e.revenue_ht) AS revenue_ht,sum(e.revenue_ht-e.cost_ht) AS margin_ht FROM events e LEFT JOIN public.trade_assignments a ON a.company_id=e.company_id AND a.source_type=e.source_type AND a.source_id=e.source_id LEFT JOIN public.company_trades t ON t.company_id=a.company_id AND t.id=a.trade_id GROUP BY e.company_id,e.project_id,a.trade_id,t.name;
GRANT SELECT ON public.trade_profitability TO authenticated,service_role; REVOKE ALL ON public.trade_profitability FROM anon;
;
