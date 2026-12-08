-- Planning : un chantier peut être attribué à une équipe ou à une personne (pas les deux).
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS assigned_team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL;
ALTER TABLE public.projects DROP CONSTRAINT IF EXISTS projects_one_assignee;
ALTER TABLE public.projects ADD CONSTRAINT projects_one_assignee CHECK (assigned_team_id IS NULL OR assigned_employee_id IS NULL);
