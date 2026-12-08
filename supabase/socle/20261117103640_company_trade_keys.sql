-- Socle LENK OS, migration 20261117103640 (company_trade_keys), copiée depuis l'historique de la base BTP.
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS trade_keys text[] NOT NULL DEFAULT '{}';
UPDATE public.companies SET trade_keys = ARRAY['tous'] WHERE trades_confirmed_at IS NOT NULL AND trade_keys = '{}';
UPDATE public.companies SET trades = '' WHERE trades = '{tous}';
SELECT id, name, trades, trade_keys, trades_confirmed_at FROM public.companies;
;
