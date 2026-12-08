-- Appliquée via MCP (project_assignments) : plusieurs salariés par chantier (le planning par salarié s'appuie dessus).
-- Les anciennes colonnes projects.assigned_employee_id / assigned_team_id restent lues (rien n'est perdu).
CREATE TABLE IF NOT EXISTS public.project_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  start_date date,
  end_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, employee_id),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date),
  FOREIGN KEY (company_id, project_id) REFERENCES public.projects(company_id, id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, employee_id) REFERENCES public.employees(company_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS project_assignments_company_idx ON public.project_assignments(company_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_assignments TO authenticated;
GRANT ALL ON public.project_assignments TO service_role;
ALTER TABLE public.project_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY project_assignments_tenant ON public.project_assignments FOR ALL TO authenticated
  USING (public.can_access_company(company_id, 'projects')) WITH CHECK (public.can_access_company(company_id, 'projects'));
