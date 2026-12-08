-- Socle LENK OS, migration 20261113103446 (0023_restrict_advanced_finance_grants), copiée depuis l'historique de la base BTP.
REVOKE ALL ON public.bank_accounts,public.bank_transactions,public.bank_matches,public.company_trades,public.trade_assignments,public.allowance_rates,public.allowance_entries FROM anon;
REVOKE UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.bank_accounts,public.bank_transactions,public.bank_matches,public.company_trades,public.allowance_rates,public.allowance_entries FROM authenticated;
GRANT UPDATE ON public.bank_transactions TO authenticated;
CREATE FUNCTION public.protect_bank_transaction() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Mouvement bancaire immuable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER protect_bank_transaction BEFORE UPDATE ON public.bank_transactions FOR EACH ROW EXECUTE FUNCTION public.protect_bank_transaction();
REVOKE ALL ON FUNCTION public.validate_bank_transaction(),public.validate_bank_match(),public.validate_trade_assignment(),public.validate_allowance_entry(),public.protect_financial_linked_expense(),public.protect_bank_transaction() FROM PUBLIC;
;
