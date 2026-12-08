-- Rapprochement des virements de loyer avec le relevé bancaire (call_id vide = virement écarté).
create table if not exists public.immo_rent_matches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  transaction_id uuid not null unique references public.bank_transactions(id) on delete cascade,
  call_id uuid references public.immo_rent_calls(id) on delete set null,
  amount numeric(10,2) not null default 0,
  created_at timestamptz not null default now()
);
alter table public.immo_rent_matches enable row level security;
drop policy if exists immo_rent_matches_tenant on public.immo_rent_matches;
create policy immo_rent_matches_tenant on public.immo_rent_matches for all to authenticated
  using (public.can_access_company(company_id, 'immo')) with check (public.can_access_company(company_id, 'immo'));
grant select, insert, update, delete on public.immo_rent_matches to authenticated;
grant all on public.immo_rent_matches to service_role;
