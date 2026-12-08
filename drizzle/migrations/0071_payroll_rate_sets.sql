-- Appliquée via Supabase (apply_migration 0071_payroll_rate_sets).
-- Taux de paie datés, communs à toutes les entreprises, gérés par l'administrateur de la plateforme (service_role uniquement).
CREATE TABLE IF NOT EXISTS public.payroll_rate_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  effective_from date NOT NULL UNIQUE,
  label text NOT NULL,
  verified_on date NOT NULL,
  sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  rates jsonb NOT NULL,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.payroll_rate_sets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payroll_rate_sets FROM anon, authenticated;
GRANT ALL ON public.payroll_rate_sets TO service_role;
COMMENT ON TABLE public.payroll_rate_sets IS 'Taux de paie par date d''effet, communs à toutes les entreprises ; modifiables par l''administrateur de la plateforme uniquement.';
