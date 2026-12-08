-- Socle LENK OS, migration 20261113103955 (0024_ai_usage), copiée depuis l'historique de la base BTP.
CREATE TABLE public.ai_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  kind text NOT NULL CHECK (length(trim(kind)) > 0),
  input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_usage_company_day ON public.ai_usage (company_id, created_at);
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_usage FROM anon, authenticated;
GRANT SELECT, INSERT ON public.ai_usage TO authenticated;
GRANT ALL ON public.ai_usage TO service_role;
CREATE POLICY ai_usage_read ON public.ai_usage FOR SELECT TO authenticated USING (public.is_company_owner(company_id));
CREATE POLICY ai_usage_insert ON public.ai_usage FOR INSERT TO authenticated WITH CHECK (public.can_access_company(company_id, 'projects'));
COMMENT ON TABLE public.ai_usage IS 'Une ligne par appel IA, pour plafonner la consommation par entreprise et par jour. Insert-only: pas de modification ni suppression côté utilisateur.';
;
