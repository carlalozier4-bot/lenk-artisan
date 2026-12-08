-- Protection de la participation LENK OS : suspension, alertes plateforme, journal des accès propriétaires.
create table if not exists public.immo_agency_suspensions (
  company_id uuid primary key references public.companies(id) on delete cascade,
  since timestamptz not null default now(),
  invoice_id text,
  reason text not null default 'facture_impayee'
);
create table if not exists public.platform_alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  ref text not null,
  company_id uuid references public.companies(id) on delete cascade,
  message text not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (kind, ref)
);
create table if not exists public.immo_owner_access_log (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  owner_name text,
  action text not null,
  actor_id uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists immo_owner_access_log_company_idx on public.immo_owner_access_log(company_id, created_at desc);
alter table public.immo_agency_suspensions enable row level security;
alter table public.platform_alerts enable row level security;
alter table public.immo_owner_access_log enable row level security;
revoke all on public.immo_agency_suspensions, public.platform_alerts, public.immo_owner_access_log from anon, authenticated;
grant all on public.immo_agency_suspensions, public.platform_alerts, public.immo_owner_access_log to service_role;
