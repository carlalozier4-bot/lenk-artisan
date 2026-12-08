-- LENK OS Hôtellerie : suivi du reversement de la taxe de séjour à la commune, et profils voyageur.

create table public.hotel_tax_settings (
  company_id uuid primary key references public.companies(id) on delete cascade,
  commune text not null default '' check (length(commune) <= 200),
  portal_url text not null default '' check (portal_url = '' or portal_url ~ '^https://[^\s]+$'),
  periodicity text not null default 'trimestrielle' check (periodicity in ('mensuelle','trimestrielle','semestrielle','annuelle')),
  deadline_days integer not null default 30 check (deadline_days between 0 and 120),
  reminders boolean not null default true,
  last_reminder_on date,
  updated_at timestamptz not null default now()
);

create table public.hotel_tax_filings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  amount numeric(12,2) not null default 0 check (amount >= 0),
  status text not null default 'À déclarer' check (status in ('À déclarer','Déclarée','Reversée')),
  declared_on date,
  paid_on date,
  reference text not null default '' check (length(reference) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, period_start),
  check (period_end > period_start)
);

-- Profil voyageur : heure d'arrivée prévue indiquée par le voyageur sur sa page « Mon séjour ».
alter table public.hotel_bookings add column expected_arrival text not null default '' check (length(expected_arrival) <= 40);

do $$ declare t text; begin
  foreach t in array array['hotel_tax_settings','hotel_tax_filings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_access_company(company_id, ''immo'')) with check (public.can_access_company(company_id, ''immo''))', t || '_tenant', t);
  end loop;
end $$;
