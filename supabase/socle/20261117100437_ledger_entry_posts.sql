-- Socle LENK OS, migration 20261117100437 (ledger_entry_posts), copiée depuis l'historique de la base BTP.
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
;
