-- Socle LENK OS, migration 20261114190645 (employee_space_invitations), copiée depuis l'historique de la base BTP.
create table public.company_invitations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  employee_id uuid not null,
  token_hash text not null unique,
  permissions text[] not null default array['timesheets']::text[],
  created_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  used_at timestamptz,
  used_by uuid,
  constraint invitation_employee_company foreign key (company_id, employee_id) references public.employees(company_id, id) on delete cascade,
  constraint invitation_permissions_allowed check (permissions <@ array['timesheets','site_logs']::text[] and cardinality(permissions) > 0)
);
alter table public.company_invitations enable row level security;
revoke all on public.company_invitations from anon, authenticated;
grant all on public.company_invitations to service_role;
comment on table public.company_invitations is 'Invitations de salariés. Le jeton n''est stocké que haché ; accès serveur uniquement.';

alter table public.timesheets add column if not exists entered_by uuid;
create unique index if not exists company_members_company_user on public.company_members (company_id, user_id);

-- Les salariés n'accèdent plus aux pointages directement (ils voient les pointages de tous, avec les taux de paie) : tout passe par le serveur.
drop policy if exists timesheets_tenant on public.timesheets;
create policy timesheets_tenant on public.timesheets for all to authenticated
  using (public.can_access_company(company_id, 'timesheets') and public.is_company_owner(company_id))
  with check (public.can_access_company(company_id, 'timesheets') and public.is_company_owner(company_id));

create or replace function public.accept_company_invitation(_token_hash text, _user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare inv public.company_invitations;
begin
  select * into inv from public.company_invitations where token_hash = _token_hash for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'invalide'); end if;
  if inv.used_at is not null then return jsonb_build_object('ok', false, 'reason', 'deja_utilisee'); end if;
  if inv.expires_at < now() then return jsonb_build_object('ok', false, 'reason', 'expiree'); end if;
  if exists (select 1 from public.companies where owner_id = _user) then return jsonb_build_object('ok', false, 'reason', 'compte_dirigeant'); end if;
  if exists (select 1 from public.company_members where user_id = _user) then return jsonb_build_object('ok', false, 'reason', 'deja_membre'); end if;
  if exists (select 1 from public.employees where id = inv.employee_id and user_id is not null) then return jsonb_build_object('ok', false, 'reason', 'compagnon_deja_lie'); end if;
  insert into public.company_members (company_id, user_id, role, permissions) values (inv.company_id, _user, 'employee', inv.permissions);
  update public.employees set user_id = _user where id = inv.employee_id and company_id = inv.company_id;
  update public.company_invitations set used_at = now(), used_by = _user where id = inv.id;
  return jsonb_build_object('ok', true, 'company_id', inv.company_id);
end $$;
revoke execute on function public.accept_company_invitation(text, uuid) from public, anon, authenticated;
grant execute on function public.accept_company_invitation(text, uuid) to service_role;
;
