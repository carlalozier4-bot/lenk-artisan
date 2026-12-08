-- Espaces avec compte (e-mail + mot de passe) pour vendeurs, bailleurs et acquéreurs.
create table if not exists public.immo_client_invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null check (kind in ('vendeur','bailleur','acquereur')),
  ref_id uuid not null,
  client_name text not null,
  client_email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.immo_client_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null check (kind in ('vendeur','bailleur','acquereur')),
  ref_id uuid not null,
  client_name text not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, company_id, kind, ref_id)
);
create index if not exists immo_client_accounts_company_idx on public.immo_client_accounts(company_id);
alter table public.immo_client_invites enable row level security;
alter table public.immo_client_accounts enable row level security;
revoke all on public.immo_client_invites, public.immo_client_accounts from anon, authenticated;
grant all on public.immo_client_invites, public.immo_client_accounts to service_role;
