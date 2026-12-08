-- Encaissement automatique (Stripe Connect Standard : l'argent va directement sur le compte Stripe de l'agence)
-- et facturation mensuelle de l'agence par LENK OS selon le nombre de profils propriétaires actifs.
alter table public.immo_owner_billing
  add column if not exists stripe_account_id text,
  add column if not exists stripe_charges_enabled boolean not null default false;

create table if not exists public.immo_owner_billing_runs (
  company_id uuid not null references public.companies(id) on delete cascade,
  period date not null,
  profiles integer not null,
  amount_cents integer not null,
  invoice_id text,
  status text not null default 'facture',
  created_at timestamptz not null default now(),
  primary key (company_id, period)
);
alter table public.immo_owner_billing_runs enable row level security;
revoke all on public.immo_owner_billing_runs from anon, authenticated;
grant all on public.immo_owner_billing_runs to service_role;
revoke insert, update on public.immo_owner_billing from authenticated;
grant insert (company_id, payment_url, price_cents, updated_at), update (payment_url, price_cents, updated_at) on public.immo_owner_billing to authenticated;
alter table public.immo_owner_accounts add column if not exists paid_via text check (paid_via in ('stripe','manuel'));
