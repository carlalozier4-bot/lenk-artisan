-- Appliquée via Supabase (apply_migration 0070_payroll).
-- Paramètres de paie (entreprise), absences (congés, maladie, AT…), bulletins de paie (brouillon -> validé, figé).
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS payroll_settings jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.employee_absences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('conge_paye','maladie','accident_travail','sans_solde','ferie_chome','intemperies','autre_paye')),
  start_date date NOT NULL,
  end_date date NOT NULL,
  days numeric NOT NULL CHECK (days > 0),
  maintien_pct numeric NOT NULL DEFAULT 0 CHECK (maintien_pct >= 0 AND maintien_pct <= 100),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date),
  FOREIGN KEY (company_id, employee_id) REFERENCES public.employees(company_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS employee_absences_company_idx ON public.employee_absences(company_id, start_date);

CREATE TABLE IF NOT EXISTS public.payslips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL,
  period text NOT NULL CHECK (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','validated')),
  snapshot jsonb NOT NULL,
  gross numeric NOT NULL DEFAULT 0,
  net_to_pay numeric NOT NULL DEFAULT 0,
  employer_cost numeric NOT NULL DEFAULT 0,
  correction_note text NOT NULL DEFAULT '',
  validated_at timestamptz,
  validated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, employee_id, period),
  FOREIGN KEY (company_id, employee_id) REFERENCES public.employees(company_id, id)
);
CREATE INDEX IF NOT EXISTS payslips_company_period_idx ON public.payslips(company_id, period);

CREATE OR REPLACE FUNCTION public.payslip_freeze() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'validated' THEN RAISE EXCEPTION 'Un bulletin validé ne peut pas être supprimé : rouvrez-le d''abord.'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'validated' AND NEW.status = 'validated' AND (NEW.snapshot IS DISTINCT FROM OLD.snapshot OR NEW.gross IS DISTINCT FROM OLD.gross OR NEW.net_to_pay IS DISTINCT FROM OLD.net_to_pay OR NEW.employer_cost IS DISTINCT FROM OLD.employer_cost) THEN
    RAISE EXCEPTION 'Un bulletin validé est figé : rouvrez-le (avec un motif) pour le corriger.';
  END IF;
  NEW.updated_at = now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS payslip_freeze_trg ON public.payslips;
CREATE TRIGGER payslip_freeze_trg BEFORE UPDATE OR DELETE ON public.payslips FOR EACH ROW EXECUTE FUNCTION public.payslip_freeze();

ALTER TABLE public.employee_absences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payslips ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.employee_absences, public.payslips FROM anon, authenticated;
GRANT ALL ON public.employee_absences, public.payslips TO service_role;
