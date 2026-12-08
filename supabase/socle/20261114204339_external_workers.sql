-- Socle LENK OS, migration 20261114204339 (external_workers), copiée depuis l'historique de la base BTP.
create table public.external_workers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null check (kind in ('sous_traitant','extra')),
  status text not null default 'actif' check (status in ('actif','archive')),
  -- identité
  display_name text not null check (length(trim(display_name)) between 1 and 200),
  first_name text not null default '', last_name text not null default '',
  legal_form text not null default '', siret text not null default '', vat_number text not null default '', naf_code text not null default '', rcs_city text not null default '',
  birth_date date, birth_place text not null default '', nationality text not null default '',
  -- coordonnées
  address text not null default '', postal_code text not null default '', city text not null default '', country text not null default 'France',
  contact_name text not null default '', contact_role text not null default '', phone text not null default '', email text not null default '',
  emergency_name text not null default '', emergency_phone text not null default '',
  -- métier
  trade text not null default '', qualifications text not null default '', habilitations text not null default '',
  -- contrat et tarifs
  employment_type text not null default '', agency_name text not null default '', agency_contract_ref text not null default '',
  pay_mode text not null default 'hourly' check (pay_mode in ('hourly','daily','fixed')),
  rate_ht numeric check (rate_ht is null or rate_ht >= 0),
  payment_terms_days integer check (payment_terms_days is null or payment_terms_days between 0 and 180),
  contract_ref text not null default '', mission_start date, mission_end date,
  dc4_status text not null default 'non_concerne' check (dc4_status in ('non_concerne','a_declarer','declare','accepte')),
  -- conformité
  kbis_date date, urssaf_vigilance_expires date, tax_regularity_date date,
  decennale_insurer text not null default '', decennale_policy text not null default '', decennale_expires date,
  rc_insurer text not null default '', rc_policy text not null default '', rc_expires date,
  btp_card_number text not null default '', btp_card_expires date,
  work_permit_type text not null default '', work_permit_expires date,
  -- paiement
  bank_name text not null default '', iban text not null default '', bic text not null default '',
  notes text not null default '' check (length(notes) <= 2000),
  -- chantiers concernés et accès
  project_ids uuid[] not null default '{}',
  user_id uuid,
  created_at timestamptz not null default now(),
  unique (company_id, id)
);
create index external_workers_company on public.external_workers(company_id, kind, status);
alter table public.external_workers enable row level security;
revoke all on public.external_workers from anon, authenticated;
grant select, insert, update, delete on public.external_workers to service_role;

-- pointages, contrôles, photos et invitations : un salarié OU un intervenant externe
alter table public.time_punches alter column employee_id drop not null;
alter table public.time_punches add column worker_id uuid;
alter table public.time_punches add constraint punch_worker_company foreign key (company_id, worker_id) references public.external_workers(company_id, id) on delete cascade;
alter table public.time_punches add constraint punch_one_subject check ((employee_id is null) <> (worker_id is null));
create index time_punches_worker on public.time_punches(company_id, worker_id, punched_at);

alter table public.work_day_controls alter column employee_id drop not null;
alter table public.work_day_controls add column worker_id uuid;
alter table public.work_day_controls add constraint control_worker_company foreign key (company_id, worker_id) references public.external_workers(company_id, id) on delete cascade;
alter table public.work_day_controls add constraint control_one_subject check ((employee_id is null) <> (worker_id is null));
alter table public.work_day_controls add constraint control_worker_day unique (company_id, worker_id, day);

alter table public.site_photos add column worker_id uuid references public.external_workers(id) on delete set null;

alter table public.company_invitations alter column employee_id drop not null;
alter table public.company_invitations add column worker_id uuid;
alter table public.company_invitations add constraint invitation_worker_company foreign key (company_id, worker_id) references public.external_workers(company_id, id) on delete cascade;
alter table public.company_invitations add constraint invitation_one_subject check ((employee_id is null) <> (worker_id is null));

alter table public.company_members drop constraint company_members_role_check;
alter table public.company_members add constraint company_members_role_check check (role in ('employee','manager','external'));

create or replace function public.accept_company_invitation(_token_hash text, _user uuid)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare inv public.company_invitations;
begin
  select * into inv from public.company_invitations where token_hash = _token_hash for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'invalide'); end if;
  if inv.used_at is not null then return jsonb_build_object('ok', false, 'reason', 'deja_utilisee'); end if;
  if inv.expires_at < now() then return jsonb_build_object('ok', false, 'reason', 'expiree'); end if;
  if exists (select 1 from public.companies where owner_id = _user) then return jsonb_build_object('ok', false, 'reason', 'compte_dirigeant'); end if;
  if exists (select 1 from public.company_members where user_id = _user) then return jsonb_build_object('ok', false, 'reason', 'deja_membre'); end if;
  if inv.employee_id is not null then
    if exists (select 1 from public.employees where id = inv.employee_id and user_id is not null) then return jsonb_build_object('ok', false, 'reason', 'compagnon_deja_lie'); end if;
    insert into public.company_members (company_id, user_id, role, permissions) values (inv.company_id, _user, 'employee', inv.permissions);
    update public.employees set user_id = _user where id = inv.employee_id and company_id = inv.company_id;
  else
    if exists (select 1 from public.external_workers where id = inv.worker_id and user_id is not null) then return jsonb_build_object('ok', false, 'reason', 'compagnon_deja_lie'); end if;
    insert into public.company_members (company_id, user_id, role, permissions) values (inv.company_id, _user, 'external', array['timesheets','site_logs']);
    update public.external_workers set user_id = _user where id = inv.worker_id and company_id = inv.company_id;
  end if;
  update public.company_invitations set used_at = now(), used_by = _user where id = inv.id;
  return jsonb_build_object('ok', true, 'company_id', inv.company_id);
end $function$;
;
