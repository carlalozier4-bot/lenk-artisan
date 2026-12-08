-- Régularisation annuelle des charges : provisions appelées vs charges réelles.
create table if not exists public.immo_charge_regularisations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  lease_id uuid not null references public.immo_leases(id) on delete cascade,
  year integer not null check (year between 2000 and 2100),
  provisions numeric(10,2) not null default 0,
  actual numeric(10,2) not null check (actual >= 0),
  balance numeric(10,2) not null,
  applied_call_id uuid references public.immo_rent_calls(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (lease_id, year)
);
alter table public.immo_charge_regularisations enable row level security;
drop policy if exists immo_charge_regularisations_tenant on public.immo_charge_regularisations;
create policy immo_charge_regularisations_tenant on public.immo_charge_regularisations for all to authenticated
  using (public.can_access_company(company_id, 'immo')) with check (public.can_access_company(company_id, 'immo'));
grant select, insert, update, delete on public.immo_charge_regularisations to authenticated;
grant all on public.immo_charge_regularisations to service_role;
