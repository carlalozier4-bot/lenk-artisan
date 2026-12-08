-- Socle LENK OS, migration 20261117103613 (company_trades), copiée depuis l'historique de la base BTP.
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS trades text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS trades_confirmed_at timestamptz;
UPDATE public.companies SET trades = ARRAY['tous'], trades_confirmed_at = now() WHERE trades_confirmed_at IS NULL;
;
