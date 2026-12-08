-- Socle LENK OS, migration 20261117095205 (calendar_feeds), copiée depuis l'historique de la base BTP.
CREATE TABLE IF NOT EXISTS public.calendar_feeds(
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(24),'hex'),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.calendar_feeds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.calendar_feeds FROM anon, authenticated;
GRANT ALL ON public.calendar_feeds TO service_role;
;
