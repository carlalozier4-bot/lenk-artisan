-- Socle LENK OS, migration 20261116085604 (0069_accounting_closing_inputs), copiée depuis l'historique de la base BTP.
create table if not exists public.acc_opening_balances (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  fiscal_year integer not null check (fiscal_year between 2000 and 2100),
  account text not null check (account ~ '^[0-9]{3,10}$'),
  label text not null default '',
  debit numeric(14,2) not null default 0 check (debit >= 0),
  credit numeric(14,2) not null default 0 check (credit >= 0),
  created_at timestamptz not null default now()
);
create table if not exists public.acc_loans (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  label text not null,
  lender text not null default '',
  principal numeric(14,2) not null check (principal > 0),
  annual_rate numeric(6,3) not null default 0 check (annual_rate >= 0 and annual_rate <= 30),
  start_date date not null,
  months integer not null check (months between 1 and 480),
  created_at timestamptz not null default now()
);
create table if not exists public.acc_closing_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  fiscal_year integer not null check (fiscal_year between 2000 and 2100),
  kind text not null check (kind in ('stock','fnp','fae','cca','pca')),
  label text not null,
  account text not null check (account ~ '^[0-9]{3,10}$'),
  amount_ht numeric(14,2) not null check (amount_ht >= 0),
  vat numeric(14,2) not null default 0 check (vat >= 0),
  created_at timestamptz not null default now()
);
create table if not exists public.acc_assets (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  label text not null,
  acquired_on date not null,
  cost_ht numeric(14,2) not null check (cost_ht > 0),
  duration_years integer not null check (duration_years between 1 and 50),
  account text not null default '215400' check (account ~ '^[0-9]{3,10}$'),
  src text check (src in ('exp','op')),
  source_id uuid,
  created_at timestamptz not null default now()
);
create unique index if not exists acc_assets_source_uq on public.acc_assets (company_id, src, source_id) where source_id is not null;
alter table public.acc_opening_balances enable row level security;
alter table public.acc_loans enable row level security;
alter table public.acc_closing_items enable row level security;
alter table public.acc_assets enable row level security;
revoke all on public.acc_opening_balances, public.acc_loans, public.acc_closing_items, public.acc_assets from anon, authenticated;
grant all on public.acc_opening_balances, public.acc_loans, public.acc_closing_items, public.acc_assets to service_role;
;
