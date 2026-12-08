-- Socle LENK OS, migration 20261115113532 (0056_suivi_securite_salarie), copiée depuis l'historique de la base BTP.

alter table public.employees
  add column if not exists trade text not null default '',
  add column if not exists medical_opinion text not null default '',
  add column if not exists medical_opinion_date date;
alter table public.employees drop constraint if exists employees_medical_opinion_check;
alter table public.employees add constraint employees_medical_opinion_check check (medical_opinion in ('','apte','apte_reserves','inapte','a_passer'));

create table if not exists public.employee_safety_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  employee_id uuid not null references public.employees(id) on delete cascade,
  habilitation_title text not null default '',
  habilitation_expires_on date,
  epi_name text not null default '',
  ce_standard text not null default '',
  epi_assigned_on date,
  epi_last_check_on date,
  epi_next_check_on date,
  signed_on date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  constraint employee_safety_items_content check (length(btrim(habilitation_title))>0 or length(btrim(epi_name))>0),
  constraint employee_safety_items_len check (length(habilitation_title)<=200 and length(epi_name)<=200 and length(ce_standard)<=100 and length(notes)<=1000)
);
create index if not exists employee_safety_items_company on public.employee_safety_items(company_id, employee_id);
alter table public.employee_safety_items enable row level security;
create policy employee_safety_items_access on public.employee_safety_items for all to authenticated
  using (public.can_access_company(company_id,'employees')) with check (public.can_access_company(company_id,'employees'));
grant select, insert, update, delete on public.employee_safety_items to authenticated;
grant select, insert, update, delete on public.employee_safety_items to service_role;

create or replace function public.check_safety_item_employee() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if not exists(select 1 from public.employees e where e.id=new.employee_id and e.company_id=new.company_id) then
    raise exception 'Salarié étranger à cette entreprise';
  end if;
  return new;
end $$;
drop trigger if exists employee_safety_items_employee on public.employee_safety_items;
create trigger employee_safety_items_employee before insert or update on public.employee_safety_items for each row execute function public.check_safety_item_employee();

;
