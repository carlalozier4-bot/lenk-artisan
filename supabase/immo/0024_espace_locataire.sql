-- Espace locataire : comptes reliés aux baux (par e-mail), invitations, tickets d'intervention.
update storage.buckets set allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp']
  where id = 'immo-docs';
alter table public.immo_documents drop constraint if exists immo_documents_kind_check;
alter table public.immo_documents add constraint immo_documents_kind_check
  check (kind in ('quittance','recu','bail_modele','bail_signe','edl_modele','edl_signe','courrier','assurance'));

create table if not exists public.immo_tenant_invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  lease_id uuid not null references public.immo_leases(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.immo_tenant_accounts (
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  lease_id uuid not null references public.immo_leases(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, lease_id)
);
create table if not exists public.immo_tickets (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  lease_id uuid not null references public.immo_leases(id) on delete cascade,
  property_id uuid references public.immo_properties(id) on delete set null,
  subject text not null check (length(trim(subject)) > 0),
  description text not null default '',
  type text not null default 'Autre',
  priority text not null default 'Normale' check (priority in ('Basse','Normale','Urgente')),
  availability text not null default '',
  status text not null default 'Nouveau' check (status in ('Nouveau','Validé','En cours','Résolu','Refusé')),
  photo_paths text[] not null default '{}',
  doc_paths text[] not null default '{}',
  agency_note text not null default '',
  expense_id uuid references public.immo_property_expenses(id) on delete set null,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists immo_tickets_company_idx on public.immo_tickets(company_id, status, created_at desc);
alter table public.immo_tenant_invites enable row level security;
alter table public.immo_tenant_accounts enable row level security;
alter table public.immo_tickets enable row level security;
revoke all on public.immo_tenant_invites, public.immo_tenant_accounts from anon, authenticated;
grant all on public.immo_tenant_invites, public.immo_tenant_accounts to service_role;
revoke all on public.immo_tickets from anon;
grant select, update on public.immo_tickets to authenticated;
grant all on public.immo_tickets to service_role;
drop policy if exists immo_tickets_agency on public.immo_tickets;
create policy immo_tickets_agency on public.immo_tickets for all to authenticated
  using (public.can_access_company(company_id, 'immo')) with check (public.can_access_company(company_id, 'immo'));
