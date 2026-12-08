-- Appliquée via MCP : catégorie (poste) choisie à la main pour une écriture du livre de comptes.
-- Table séparée : les écritures du livre sont chaînées par empreinte et ne se modifient jamais. Accès par le serveur (dirigeant) uniquement.
CREATE TABLE IF NOT EXISTS public.ledger_entry_posts(
  entry_id uuid PRIMARY KEY REFERENCES public.ledger_entries(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  post text NOT NULL CHECK (char_length(post) BETWEEN 2 AND 120),
  set_by uuid, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ledger_entry_posts_company_idx ON public.ledger_entry_posts(company_id);
ALTER TABLE public.ledger_entry_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ledger_entry_posts FROM anon, authenticated;
GRANT ALL ON public.ledger_entry_posts TO service_role;
