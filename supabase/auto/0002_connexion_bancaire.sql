-- Repris de LENK Immo (migration 0042) : connexion bancaire Powens propre à la base Automobile.
-- Connexion bancaire (Powens) : un lien par société, accessible uniquement côté serveur (jeton à ne jamais exposer au navigateur).
create table if not exists public.bank_connections (
  company_id uuid primary key references public.companies(id) on delete cascade,
  powens_user_id integer not null,
  access_token text not null,
  pending_state text,
  pending_at timestamptz,
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
create index if not exists bank_connections_state_idx on public.bank_connections(pending_state) where pending_state is not null;
create index if not exists bank_connections_token_idx on public.bank_connections(access_token);
alter table public.bank_connections enable row level security;
revoke all on public.bank_connections from anon, authenticated;
grant all on public.bank_connections to service_role;

-- Comptes de la banque reliés aux comptes bancaires du logiciel.
create table if not exists public.bank_provider_accounts (
  company_id uuid not null references public.companies(id) on delete cascade,
  powens_account_id integer not null,
  bank_account_id uuid not null,
  label text not null default '',
  primary key (company_id, powens_account_id)
);
alter table public.bank_provider_accounts enable row level security;
revoke all on public.bank_provider_accounts from anon, authenticated;
grant all on public.bank_provider_accounts to service_role;
