-- Appliquée via MCP (company_trades puis company_trade_keys) : métiers exercés (personnalisation de la bibliothèque, du stock, de la rentabilité).
-- NB : la colonne texte libre « trades » (Activité & métiers, fiche entreprise) existait déjà ; les clés de métiers vont dans trade_keys.
-- Les entreprises existantes passent en « tous corps d'état » (rien ne disparaît) ; les nouvelles doivent répondre avant d'utiliser le logiciel.
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS trade_keys text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS trades_confirmed_at timestamptz;
UPDATE public.companies SET trade_keys = ARRAY['tous'] WHERE trades_confirmed_at IS NOT NULL AND trade_keys = '{}';
-- Statut du dirigeant et mode de rémunération prévu (rémunération / dividendes) : réponse obligatoire pour une société (appliquée via MCP : company_dirigeant).
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS dirigeant_status text NOT NULL DEFAULT '' CHECK (dirigeant_status IN ('', 'exploitant', 'tns', 'assimile_salarie')),
  ADD COLUMN IF NOT EXISTS dirigeant_pay text NOT NULL DEFAULT '' CHECK (dirigeant_pay IN ('', 'remuneration', 'dividendes', 'les_deux', 'aucune'));
