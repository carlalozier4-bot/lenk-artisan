-- LENK OS Automobile : volet Garage (mécanique, carrosserie, les deux).
-- Véhicules des clients, rendez-vous des deux ateliers, devis méca et carrosserie, déchets,
-- véhicules de courtoisie et de location, prêts, locations, fournisseurs & partenaires, taux horaires.
-- Même sécurité que les autres tables auto_* : RLS par entreprise, lignes liées de la même entreprise.

-- Taux horaires et réglages de l'atelier (dans les réglages du négoce, une ligne par entreprise).
alter table public.auto_settings
  add column if not exists rate_mech_t1 numeric(8,2) not null default 60 check (rate_mech_t1 >= 0),
  add column if not exists rate_mech_t2 numeric(8,2) not null default 70 check (rate_mech_t2 >= 0),
  add column if not exists rate_mech_t3 numeric(8,2) not null default 85 check (rate_mech_t3 >= 0),
  add column if not exists rate_body numeric(8,2) not null default 60 check (rate_body >= 0),
  add column if not exists rate_paint numeric(8,2) not null default 65 check (rate_paint >= 0),
  add column if not exists paint_ingredients_rate numeric(8,2) not null default 30 check (paint_ingredients_rate >= 0),
  add column if not exists garage_vat_rate numeric(5,4) not null default 0.20 check (garage_vat_rate between 0 and 1),
  add column if not exists appointment_minutes integer not null default 60 check (appointment_minutes between 10 and 600),
  add column if not exists opening_hours text not null default 'Lundi-vendredi 8h-12h / 14h-18h',
  add column if not exists reminder_email boolean not null default true,
  add column if not exists reminder_sms boolean not null default false;

-- Véhicules des clients de l'atelier (distincts du stock VO).
create table if not exists public.auto_customer_vehicles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  client_id uuid references public.auto_parties(id) on delete set null,
  client_name text not null default '',
  plate text not null default '',
  vin text not null default '',
  make text not null default '',
  model text not null default '',
  version text not null default '',
  energy text not null default '',
  first_registration date,
  mileage integer check (mileage is null or mileage >= 0),
  next_service_on date,
  next_ct_on date,
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- Véhicules du garage prêtés (courtoisie) ou loués.
create table if not exists public.auto_garage_cars (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  plate text not null default '',
  make text not null default '',
  model text not null default '',
  usage text not null default 'Courtoisie' check (usage in ('Courtoisie','Location','Courtoisie et location')),
  mileage integer check (mileage is null or mileage >= 0),
  daily_rate numeric(10,2) check (daily_rate is null or daily_rate >= 0),
  status text not null default 'Disponible' check (status in ('Disponible','Prêté','Loué','Immobilisé')),
  insurance_ends_on date,
  next_ct_on date,
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- Devis mécanique et carrosserie : lignes main-d'œuvre (heures x taux), pièces, peinture, ingrédients.
create table if not exists public.auto_garage_quotes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null default '',                     -- DEV-AAAA-NNN
  workshop text not null default 'Mécanique' check (workshop in ('Mécanique','Carrosserie')),
  client_id uuid references public.auto_parties(id) on delete set null,
  client_name text not null default '',
  customer_vehicle_id uuid references public.auto_customer_vehicles(id) on delete set null,
  vehicle_label text not null default '',
  mileage integer check (mileage is null or mileage >= 0),
  issued_on date not null default current_date,
  valid_until date,
  status text not null default 'Brouillon' check (status in ('Brouillon','Envoyé','Accepté','Refusé','Facturé')),
  lines jsonb not null default '[]'::jsonb check (jsonb_typeof(lines) = 'array'),
  insurer text not null default '',                 -- carrosserie : assureur, n° de sinistre, expert, franchise
  claim_ref text not null default '',
  expert text not null default '',
  deductible numeric(10,2) check (deductible is null or deductible >= 0),
  total_ht numeric(12,2) not null default 0,
  total_vat numeric(12,2) not null default 0,
  total_ttc numeric(12,2) not null default 0,
  invoice_ref text not null default '',             -- FA-AAAA-NNN, attribué à la facturation
  invoiced_on date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

-- Rendez-vous des ateliers (deux agendas qui partagent les mêmes données).
create table if not exists public.auto_appointments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null default '',                     -- RDV-AAAA-NNN
  workshop text not null default 'Mécanique' check (workshop in ('Mécanique','Carrosserie')),
  client_id uuid references public.auto_parties(id) on delete set null,
  client_name text not null default '',
  client_email text not null default '',
  client_phone text not null default '',
  customer_vehicle_id uuid references public.auto_customer_vehicles(id) on delete set null,
  vehicle_label text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  service text not null default '',
  quote_id uuid references public.auto_garage_quotes(id) on delete set null,
  courtesy_car_id uuid references public.auto_garage_cars(id) on delete set null,
  status text not null default 'Confirmé' check (status in ('Demandé','Confirmé','Véhicule déposé','Terminé','Annulé','Absent')),
  sms_consent boolean not null default false,
  confirmation_sent_at timestamptz,
  reminder_sent_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (company_id, ref)
);

-- Registre des déchets de l'atelier (huiles, filtres, batteries, liquides, pneus…).
create table if not exists public.auto_waste (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null default 'Huiles usagées',
  hazardous boolean not null default true,
  quantity numeric(10,2) not null default 0 check (quantity >= 0),
  unit text not null default 'L' check (unit in ('L','kg','unités')),
  stored_on date not null default current_date,
  status text not null default 'Stocké' check (status in ('Stocké','Enlèvement demandé','Enlevé')),
  collector text not null default '',
  collected_on date,
  bsd_ref text not null default '',                 -- n° de bordereau (Trackdéchets) ou bon d'enlèvement
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- Prêts de véhicules de courtoisie.
create table if not exists public.auto_loans (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  car_id uuid not null references public.auto_garage_cars(id) on delete cascade,
  client_id uuid references public.auto_parties(id) on delete set null,
  client_name text not null default '',
  appointment_id uuid references public.auto_appointments(id) on delete set null,
  out_on date not null default current_date,
  due_back_on date,
  back_on date,
  km_out integer check (km_out is null or km_out >= 0),
  km_in integer check (km_in is null or km_in >= 0),
  fuel_out text not null default '',
  fuel_in text not null default '',
  license_checked boolean not null default false,
  condition_out text not null default '',
  condition_in text not null default '',
  status text not null default 'En cours' check (status in ('En cours','Rendu')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  check (km_in is null or km_out is null or km_in >= km_out)
);

-- Locations de véhicules : à qui, combien de temps, ce que ça rapporte.
create table if not exists public.auto_rentals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null default '',                     -- LOC-AAAA-NNN
  car_id uuid not null references public.auto_garage_cars(id) on delete cascade,
  client_id uuid references public.auto_parties(id) on delete set null,
  client_name text not null default '',
  starts_on date not null default current_date,
  ends_on date not null default current_date,
  days integer generated always as (ends_on - starts_on + 1) stored,
  daily_rate numeric(10,2) not null default 0 check (daily_rate >= 0),
  other_fees numeric(10,2) not null default 0 check (other_fees >= 0),   -- km supplémentaires, carburant, nettoyage…
  amount numeric(12,2) generated always as ((ends_on - starts_on + 1) * daily_rate + other_fees) stored,
  deposit numeric(10,2) not null default 0 check (deposit >= 0),         -- caution
  km_out integer check (km_out is null or km_out >= 0),
  km_in integer check (km_in is null or km_in >= 0),
  channel text not null default 'Direct',
  status text not null default 'Réservée' check (status in ('Réservée','En cours','Terminée','Annulée')),
  paid boolean not null default false,
  notes text not null default '',
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on),
  check (km_in is null or km_out is null or km_in >= km_out),
  unique (company_id, ref)
);

-- Fournisseurs et partenaires (pièces, peinture, pneus, dépannage, assurances, experts, collecte des déchets).
create table if not exists public.auto_partners (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  kind text not null default 'Pièces',
  account_number text not null default '',
  contact text not null default '',
  phone text not null default '',
  email text not null default '',
  website text not null default '',
  ordering text not null default 'Site web' check (ordering in ('Site web','Téléphone','TecCom / EDI','API')),
  api_status text not null default 'Non connecté' check (api_status in ('Non connecté','Demande en cours','Connecté')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- Références automatiques.
drop trigger if exists auto_garage_quotes_ref on public.auto_garage_quotes;
create trigger auto_garage_quotes_ref before insert on public.auto_garage_quotes for each row execute function public.auto_assign_ref('DEV', 'issued_on');
drop trigger if exists auto_appointments_ref on public.auto_appointments;
create trigger auto_appointments_ref before insert on public.auto_appointments for each row execute function public.auto_assign_ref('RDV', 'starts_at');
drop trigger if exists auto_rentals_ref on public.auto_rentals;
create trigger auto_rentals_ref before insert on public.auto_rentals for each row execute function public.auto_assign_ref('LOC', 'starts_on');

-- Numéro de facture atelier (série FA, continue) attribué quand le devis passe à « Facturé ». Jamais modifié ensuite.
create or replace function public.auto_garage_invoice() returns trigger language plpgsql set search_path = public as $$
declare v_year text; v_n integer;
begin
  if tg_op = 'UPDATE' and old.invoice_ref <> '' then
    new.invoice_ref := old.invoice_ref;
    new.invoiced_on := old.invoiced_on;
    if new.status <> 'Facturé' then raise exception 'Un devis facturé ne peut plus changer de statut : faites un avoir.'; end if;
    if new.lines is distinct from old.lines or new.total_ttc <> old.total_ttc then
      raise exception 'Une facture émise ne se modifie pas : faites un avoir.'; end if;
    return new;
  end if;
  if new.status = 'Facturé' and coalesce(new.invoice_ref, '') = '' then
    new.invoiced_on := coalesce(new.invoiced_on, current_date);
    v_year := to_char(new.invoiced_on, 'YYYY');
    perform pg_advisory_xact_lock(hashtext('auto_garage_invoice' || new.company_id::text));
    select coalesce(max(nullif(split_part(invoice_ref, '-', 3), '')::int), 0) + 1 into v_n
      from public.auto_garage_quotes where company_id = new.company_id and invoice_ref like 'FA-' || v_year || '-%';
    new.invoice_ref := 'FA-' || v_year || '-' || lpad(v_n::text, 3, '0');
  end if;
  return new;
end $$;
revoke execute on function public.auto_garage_invoice() from public, anon, authenticated;
drop trigger if exists auto_garage_quotes_invoice on public.auto_garage_quotes;
create trigger auto_garage_quotes_invoice before insert or update on public.auto_garage_quotes for each row execute function public.auto_garage_invoice();

-- Une facture atelier émise ne se supprime pas.
create or replace function public.auto_garage_keep_invoice() returns trigger language plpgsql set search_path = public as $$
begin
  if old.invoice_ref <> '' then raise exception 'Une facture émise ne se supprime pas : faites un avoir.'; end if;
  return old;
end $$;
revoke execute on function public.auto_garage_keep_invoice() from public, anon, authenticated;
drop trigger if exists auto_garage_quotes_keep on public.auto_garage_quotes;
create trigger auto_garage_quotes_keep before delete on public.auto_garage_quotes for each row execute function public.auto_garage_keep_invoice();

-- Lignes liées de la même entreprise (tiers, véhicule client, véhicule du garage, devis, rendez-vous).
create or replace function public.auto_same_company_garage() returns trigger language plpgsql set search_path = public as $$
declare j jsonb := to_jsonb(new);
begin
  if (j ->> 'client_id') is not null and not exists (select 1 from public.auto_parties where id = (j ->> 'client_id')::uuid and company_id = new.company_id) then
    raise exception 'Client inconnu pour cette entreprise.'; end if;
  if (j ->> 'customer_vehicle_id') is not null and not exists (select 1 from public.auto_customer_vehicles where id = (j ->> 'customer_vehicle_id')::uuid and company_id = new.company_id) then
    raise exception 'Véhicule client inconnu pour cette entreprise.'; end if;
  if coalesce(j ->> 'car_id', j ->> 'courtesy_car_id') is not null and not exists (select 1 from public.auto_garage_cars where id = coalesce(j ->> 'car_id', j ->> 'courtesy_car_id')::uuid and company_id = new.company_id) then
    raise exception 'Véhicule du garage inconnu pour cette entreprise.'; end if;
  if (j ->> 'quote_id') is not null and not exists (select 1 from public.auto_garage_quotes where id = (j ->> 'quote_id')::uuid and company_id = new.company_id) then
    raise exception 'Devis inconnu pour cette entreprise.'; end if;
  if (j ->> 'appointment_id') is not null and not exists (select 1 from public.auto_appointments where id = (j ->> 'appointment_id')::uuid and company_id = new.company_id) then
    raise exception 'Rendez-vous inconnu pour cette entreprise.'; end if;
  return new;
end $$;
revoke execute on function public.auto_same_company_garage() from public, anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['auto_customer_vehicles','auto_garage_cars','auto_garage_quotes','auto_appointments','auto_waste','auto_loans','auto_rentals','auto_partners'] loop
    execute format('drop trigger if exists %I on public.%I', t||'_company', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.auto_same_company_garage()', t||'_company', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t||'_tenant', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_access_company(company_id, ''immo'')) with check (public.can_access_company(company_id, ''immo''))', t||'_tenant', t);
    execute format('create index if not exists %I on public.%I (company_id)', t||'_company_idx', t);
  end loop;
end $$;

create index if not exists auto_appointments_starts_idx on public.auto_appointments (company_id, starts_at);
create index if not exists auto_appointments_reminder_idx on public.auto_appointments (starts_at) where reminder_sent_at is null;
