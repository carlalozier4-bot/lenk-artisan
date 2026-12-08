-- LENK OS Immo : mise en location et gestion locative (biens gérés, baux, loyers, reversements, candidats, états des lieux).
-- Sécurité identique aux autres modules : RLS via public.can_access_company(company_id, 'immo').

create table if not exists public.immo_properties (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null,
  address text not null,
  city text not null default '',
  property_type text not null default '',
  surface numeric(8,2) check (surface is null or surface > 0),
  rooms integer check (rooms is null or rooms >= 0),
  furnished boolean not null default false,
  zone text not null default 'Autre zone' check (zone in ('Zone très tendue','Zone tendue','Autre zone')),
  owner_name text not null,
  owner_email text not null default '',
  owner_iban_note text not null default '',
  negotiator_id uuid references public.immo_negotiators(id) on delete set null,
  management_fee_rate numeric(5,4) not null default 0.07 check (management_fee_rate between 0 and 0.3),
  dpe_class text not null default '',
  status text not null default 'Loué' check (status in ('À louer','Loué','Vacant','Travaux','Sorti du parc')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

create table if not exists public.immo_leases (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null,
  property_id uuid not null references public.immo_properties(id) on delete cascade,
  tenant_name text not null,
  tenant_email text not null default '',
  tenant_phone text not null default '',
  start_on date not null,
  end_on date,
  rent_hc numeric(10,2) not null default 0 check (rent_hc >= 0),
  charges numeric(10,2) not null default 0 check (charges >= 0),
  deposit numeric(10,2) not null default 0 check (deposit >= 0),
  payment_day integer not null default 5 check (payment_day between 1 and 28),
  irl_quarter text not null default '',
  irl_value numeric(7,2) check (irl_value is null or irl_value > 0),
  next_revision_on date,
  status text not null default 'En cours' check (status in ('En cours','Préavis donné','Terminé')),
  notice_given_on date,
  exit_on date,
  deposit_returned_on date,
  deposit_returned numeric(10,2) check (deposit_returned is null or deposit_returned >= 0),
  deposit_retained numeric(10,2) not null default 0 check (deposit_retained >= 0),
  deposit_retained_reason text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

create table if not exists public.immo_rent_calls (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  lease_id uuid not null references public.immo_leases(id) on delete cascade,
  period date not null,
  rent_hc numeric(10,2) not null default 0 check (rent_hc >= 0),
  charges numeric(10,2) not null default 0 check (charges >= 0),
  amount_due numeric(10,2) generated always as (rent_hc + charges) stored,
  amount_paid numeric(10,2) not null default 0 check (amount_paid >= 0),
  paid_on date,
  last_reminder_on date,
  created_at timestamptz not null default now(),
  unique (lease_id, period)
);

create table if not exists public.immo_property_expenses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  property_id uuid not null references public.immo_properties(id) on delete cascade,
  spent_on date not null default current_date,
  label text not null,
  supplier text not null default '',
  amount numeric(10,2) not null check (amount >= 0),
  recoverable boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.immo_owner_payouts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  owner_name text not null,
  period date not null,
  rents_collected numeric(12,2) not null default 0,
  fees_ttc numeric(12,2) not null default 0,
  expenses numeric(12,2) not null default 0,
  net_amount numeric(12,2) not null default 0,
  paid_on date,
  created_at timestamptz not null default now(),
  unique (company_id, owner_name, period)
);

create table if not exists public.immo_applicants (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null,
  property_id uuid references public.immo_properties(id) on delete set null,
  name text not null,
  email text not null default '',
  phone text not null default '',
  monthly_income numeric(10,2) check (monthly_income is null or monthly_income >= 0),
  guarantor text not null default '',
  occupants integer check (occupants is null or occupants >= 1),
  status text not null default 'Dossier reçu' check (status in ('Dossier reçu','Dossier complet','Visite faite','Accepté','Refusé','Désisté')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

create table if not exists public.immo_inspections (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  lease_id uuid not null references public.immo_leases(id) on delete cascade,
  kind text not null default 'Entrée' check (kind in ('Entrée','Sortie')),
  done_on date not null default current_date,
  keys_count integer check (keys_count is null or keys_count >= 0),
  meters text not null default '',
  remarks text not null default '',
  conforming boolean not null default true,
  tenant_signature_png text check (tenant_signature_png is null or (tenant_signature_png like 'data:image/png;base64,%' and length(tenant_signature_png) < 400000)),
  signed_on timestamptz,
  created_at timestamptz not null default now()
);

-- Un état des lieux signé ne peut plus être modifié ni supprimé.
create or replace function public.immo_inspection_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.signed_on is not null then raise exception 'Un état des lieux signé ne peut pas être supprimé.'; end if;
    return old;
  end if;
  if old.signed_on is not null then raise exception 'Un état des lieux signé ne peut pas être modifié.'; end if;
  return new;
end $$;
drop trigger if exists immo_inspection_guard on public.immo_inspections;
create trigger immo_inspection_guard before update or delete on public.immo_inspections
  for each row execute function public.immo_inspection_guard();

do $$
declare t text;
begin
  foreach t in array array['immo_properties','immo_leases','immo_rent_calls','immo_property_expenses','immo_owner_payouts','immo_applicants','immo_inspections'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t||'_tenant', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_access_company(company_id, ''immo'')) with check (public.can_access_company(company_id, ''immo''))', t||'_tenant', t);
  end loop;
end $$;

create index if not exists immo_leases_property_idx on public.immo_leases(property_id);
create index if not exists immo_rent_calls_lease_idx on public.immo_rent_calls(lease_id, period);
create index if not exists immo_expenses_property_idx on public.immo_property_expenses(property_id, spent_on);
