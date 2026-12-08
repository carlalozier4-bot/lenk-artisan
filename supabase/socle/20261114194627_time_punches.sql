-- Socle LENK OS, migration 20261114194627 (time_punches), copiée depuis l'historique de la base BTP.
create table public.time_punches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  employee_id uuid not null,
  user_id uuid,
  project_id uuid,
  kind text not null check (kind in ('arrivee','pause_debut','pause_fin','depart')),
  punched_at timestamptz not null default now(),
  last_sign_in_at timestamptz,
  source text not null default 'salarie' check (source in ('salarie','dirigeant')),
  note text not null default '',
  created_at timestamptz not null default now(),
  constraint punch_employee_company foreign key (company_id, employee_id) references public.employees(company_id, id) on delete cascade,
  constraint punch_manual_needs_note check (source = 'salarie' or length(trim(note)) > 0)
);
create index time_punches_company_day on public.time_punches (company_id, punched_at desc);
create index time_punches_employee on public.time_punches (employee_id, punched_at desc);
alter table public.time_punches enable row level security;
revoke all on public.time_punches from anon, authenticated;
grant select on public.time_punches to authenticated;
grant all on public.time_punches to service_role;
create policy time_punches_owner_read on public.time_punches for select to authenticated
  using (public.is_company_owner(company_id) and public.can_access_company(company_id, 'timesheets'));
comment on table public.time_punches is 'Pointages horodatés par le serveur. Jamais modifiés ni supprimés : une correction du dirigeant est un nouveau pointage (source dirigeant, motif obligatoire).';

create or replace function public.time_punches_immutable() returns trigger language plpgsql as $$
begin
  -- Les suppressions en cascade (entreprise ou salarié supprimés) restent possibles ; tout le reste est interdit.
  if pg_trigger_depth() > 1 then return old; end if;
  raise exception 'Les pointages ne sont ni modifiables ni supprimables';
end $$;
create trigger time_punches_no_update before update on public.time_punches for each row execute function public.time_punches_immutable();
create trigger time_punches_no_delete before delete on public.time_punches for each row execute function public.time_punches_immutable();

create table public.work_day_controls (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  employee_id uuid not null,
  day date not null,
  net_minutes integer not null check (net_minutes >= 0),
  project_id uuid,
  timesheet_id uuid,
  validated_by uuid not null,
  validated_at timestamptz not null default now(),
  constraint work_day_employee_company foreign key (company_id, employee_id) references public.employees(company_id, id) on delete cascade,
  unique (company_id, employee_id, day)
);
alter table public.work_day_controls enable row level security;
revoke all on public.work_day_controls from anon, authenticated;
grant select on public.work_day_controls to authenticated;
grant all on public.work_day_controls to service_role;
create policy work_day_controls_owner_read on public.work_day_controls for select to authenticated using (public.is_company_owner(company_id));
;
