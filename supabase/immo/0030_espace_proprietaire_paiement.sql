-- Espace propriétaire payant : paiement réglé directement à l'agence (son propre lien de paiement), accès ouvert après confirmation.
alter table public.immo_owner_accounts
  add column if not exists paid_until timestamptz,
  add column if not exists payment_claimed_at timestamptz;

create table if not exists public.immo_owner_billing (
  company_id uuid primary key references public.companies(id) on delete cascade,
  payment_url text not null default '',
  price_cents integer not null default 4900 check (price_cents >= 0 and price_cents <= 100000),
  updated_at timestamptz not null default now()
);
alter table public.immo_owner_billing enable row level security;
revoke all on public.immo_owner_billing from anon;
grant select, insert, update on public.immo_owner_billing to authenticated;
grant all on public.immo_owner_billing to service_role;
drop policy if exists immo_owner_billing_agency on public.immo_owner_billing;
create policy immo_owner_billing_agency on public.immo_owner_billing for all to authenticated
  using (public.can_access_company(company_id, 'immo')) with check (public.can_access_company(company_id, 'immo'));
