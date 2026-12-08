-- Espace propriétaire avec compte (e-mail + mot de passe), comme l'espace locataire : invitation à usage unique, accès sans date de fin, révocable par l'agence.
create table if not exists public.immo_owner_invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  owner_name text not null,
  owner_email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.immo_owner_accounts (
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  owner_name text not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, company_id, owner_name)
);
alter table public.immo_owner_invites enable row level security;
alter table public.immo_owner_accounts enable row level security;
revoke all on public.immo_owner_invites, public.immo_owner_accounts from anon, authenticated;
grant all on public.immo_owner_invites, public.immo_owner_accounts to service_role;
