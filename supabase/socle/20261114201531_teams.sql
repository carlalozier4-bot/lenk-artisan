-- Socle LENK OS, migration 20261114201531 (teams), copiée depuis l'historique de la base BTP.
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  leader_employee_id uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (company_id, name)
);
alter table public.teams enable row level security;
revoke all on public.teams from anon, authenticated;
grant select, insert, update, delete on public.teams to service_role;
alter table public.employees add column if not exists team_id uuid references public.teams(id) on delete set null;
alter table public.employees drop constraint if exists employees_not_own_manager;
alter table public.employees drop column if exists manager_employee_id;
;
