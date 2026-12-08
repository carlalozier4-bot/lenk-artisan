-- Socle LENK OS, migration 20261116122006 (trades_details), copiée depuis l'historique de la base BTP.
ALTER TABLE public.company_trades
  ADD COLUMN IF NOT EXISTS code text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS budget_ht numeric(12,2) NOT NULL DEFAULT 0 CHECK (budget_ht >= 0),
  ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';
GRANT UPDATE, DELETE ON public.company_trades TO authenticated;
DROP POLICY IF EXISTS trades_update ON public.company_trades;
CREATE POLICY trades_update ON public.company_trades FOR UPDATE TO authenticated USING (public.is_company_owner(company_id)) WITH CHECK (public.is_company_owner(company_id));
DROP POLICY IF EXISTS trades_delete ON public.company_trades;
CREATE POLICY trades_delete ON public.company_trades FOR DELETE TO authenticated USING (public.is_company_owner(company_id));
;
