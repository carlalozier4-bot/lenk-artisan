-- LENK OS Hôtellerie & Gîtes : modules métier de l'hébergement touristique
-- (calqués sur le classeur « LENK OS ERP — Hôtellerie & Gîtes »).
-- Sécurité identique au socle : RLS via public.can_access_company(company_id, 'immo')
-- ('immo' est la clé interne de permission « module métier » héritée du socle, conservée pour que
-- les accès d'équipe existants fonctionnent ; elle ne s'affiche nulle part).

create extension if not exists btree_gist with schema extensions;

-- Réglages de l'établissement (une ligne par entreprise).
create table public.hotel_settings (
  company_id uuid primary key references public.companies(id) on delete cascade,
  establishment_name text not null default '',
  activity text not null default 'Location saisonnière & meublés de tourisme',
  classification text not null default 'Non classé',
  -- Taxe de séjour : « par_personne » (tarif fixe de la commune, hébergements classés)
  -- ou « pourcentage » (1 à 5 % du prix par personne et par nuit, hébergements non classés), plafonné.
  tourist_tax_mode text not null default 'pourcentage' check (tourist_tax_mode in ('par_personne','pourcentage')),
  tourist_tax_rate numeric(6,4) not null default 0.05 check (tourist_tax_rate between 0 and 0.05),
  tourist_tax_flat numeric(8,2) not null default 0 check (tourist_tax_flat >= 0),
  tourist_tax_cap numeric(8,2) check (tourist_tax_cap is null or tourist_tax_cap >= 0),
  tourist_tax_additional_rate numeric(6,4) not null default 0.10 check (tourist_tax_additional_rate between 0 and 3),
  checkin_time text not null default '16:00',
  checkout_time text not null default '10:00',
  default_deposit numeric(10,2) not null default 500 check (default_deposit >= 0),
  monthly_revenue_target numeric(12,2) not null default 5000 check (monthly_revenue_target >= 0),
  linen_alert_threshold integer not null default 5 check (linen_alert_threshold >= 0),
  breakfast_enabled boolean not null default true,
  house_rules text not null default '',
  updated_at timestamptz not null default now()
);

-- Hébergements (gîtes, chambres, lodges, suites, villas…).
create table public.hotel_units (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  code text not null,
  name text not null,
  kind text not null default 'Gîte',
  capacity integer not null default 2 check (capacity between 1 and 100),
  building text not null default '',
  base_rate numeric(10,2) not null default 0 check (base_rate >= 0),
  cleaning_fee numeric(10,2) not null default 0 check (cleaning_fee >= 0),
  deposit_amount numeric(10,2) check (deposit_amount is null or deposit_amount >= 0),
  min_nights integer not null default 1 check (min_nights >= 1),
  active boolean not null default true,
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, code)
);

-- Saisons tarifaires datées. En cas de chevauchement, la priorité la plus haute l'emporte.
create table public.hotel_seasons (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  priority integer not null default 1 check (priority between 1 and 9),
  min_nights integer check (min_nights is null or min_nights >= 1),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

-- Grille tarifaire : prix d'une nuit pour un hébergement pendant une saison.
create table public.hotel_rates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  unit_id uuid not null references public.hotel_units(id) on delete cascade,
  season_id uuid not null references public.hotel_seasons(id) on delete cascade,
  nightly_rate numeric(10,2) not null check (nightly_rate >= 0),
  created_at timestamptz not null default now(),
  unique (unit_id, season_id)
);

-- Canaux de réservation et leur commission.
create table public.hotel_channels (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  commission_rate numeric(6,4) not null default 0 check (commission_rate between 0 and 1),
  -- La plateforme collecte et reverse elle-même la taxe de séjour (ex. Airbnb dans de nombreuses communes).
  collects_tourist_tax boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (company_id, name)
);

-- Fichier voyageurs.
create table public.hotel_guests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  kind text not null default 'Particulier',
  phone text not null default '',
  email text not null default '',
  city text not null default '',
  country text not null default 'France',
  preferences text not null default '',
  created_at timestamptz not null default now()
);

-- Catalogue des prestations annexes (petit-déjeuner, spa, late check-out…).
create table public.hotel_extras (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  price numeric(10,2) not null default 0 check (price >= 0),
  unit text not null default 'par séjour' check (unit in ('par séjour','par nuit','par personne','par personne et par nuit')),
  vat_rate numeric(5,4) not null default 0 check (vat_rate between 0 and 1),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Réservations / séjours. Les montants sont calculés par le serveur (moteur de prix) et figés à l'enregistrement.
create table public.hotel_bookings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null,
  booking_type text not null default 'Séjour particulier',
  guest_id uuid references public.hotel_guests(id) on delete set null,
  guest_name text not null default '',
  unit_id uuid not null references public.hotel_units(id) on delete restrict,
  channel_id uuid references public.hotel_channels(id) on delete set null,
  arrival date not null,
  departure date not null,
  nights integer generated always as (departure - arrival) stored,
  adults integer not null default 2 check (adults >= 0),
  children integer not null default 0 check (children >= 0),
  status text not null default 'Confirmée' check (status in ('Option','Confirmée','En cours','Terminée','Annulée','No-show')),
  payment_status text not null default 'En attente' check (payment_status in ('En attente','Acompte reçu','Payée','Remboursée')),
  -- Prix par nuit imposé (laisser vide pour appliquer la grille des saisons).
  rate_override numeric(10,2) check (rate_override is null or rate_override >= 0),
  nights_amount numeric(12,2) not null default 0,
  cleaning_fee numeric(10,2) not null default 0,
  extras_amount numeric(12,2) not null default 0,
  tourist_tax numeric(10,2) not null default 0,
  tourist_tax_collected_by_channel boolean not null default false,
  commission numeric(10,2) not null default 0,
  total_ttc numeric(12,2) not null default 0,
  net_amount numeric(12,2) not null default 0,
  deposit_paid numeric(12,2) not null default 0 check (deposit_paid >= 0),
  security_deposit numeric(10,2) not null default 0 check (security_deposit >= 0),
  security_deposit_status text not null default 'Non demandée' check (security_deposit_status in ('Non demandée','Empreinte CB','Encaissée','Restituée','Retenue partielle')),
  security_deposit_retained numeric(10,2) not null default 0 check (security_deposit_retained >= 0),
  notes text not null default '',
  invoice_id uuid references public.invoices(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, ref),
  check (departure > arrival),
  -- Anti-surbooking : deux séjours actifs ne peuvent pas occuper le même hébergement la même nuit.
  constraint hotel_bookings_no_overlap exclude using gist (
    unit_id with =, daterange(arrival, departure, '[)') with &&
  ) where (status not in ('Annulée','No-show'))
);

-- Prestations annexes ajoutées à un séjour.
create table public.hotel_booking_extras (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  booking_id uuid not null references public.hotel_bookings(id) on delete cascade,
  extra_id uuid references public.hotel_extras(id) on delete set null,
  label text not null,
  quantity numeric(10,2) not null default 1 check (quantity > 0),
  unit_price numeric(10,2) not null default 0 check (unit_price >= 0),
  total numeric(12,2) generated always as (round(quantity * unit_price, 2)) stored,
  created_at timestamptz not null default now()
);

-- Intendance : rotations de ménage et contrôles.
create table public.hotel_housekeeping (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  unit_id uuid not null references public.hotel_units(id) on delete cascade,
  booking_id uuid references public.hotel_bookings(id) on delete set null,
  planned_on date not null default current_date,
  kind text not null default 'Ménage complet départ',
  time_slot text not null default '',
  linen text not null default '',
  status text not null default 'À faire' check (status in ('À faire','En cours','Conforme','À reprendre')),
  restock_notes text not null default '',
  staff text not null default '',
  created_at timestamptz not null default now()
);

-- États des lieux d'entrée / de sortie, clés et caution.
create table public.hotel_checks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  booking_id uuid not null references public.hotel_bookings(id) on delete cascade,
  kind text not null default 'Check-in' check (kind in ('Check-in','Check-out')),
  done_on date not null default current_date,
  condition text not null default 'Conforme',
  keys text not null default '',
  decision text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- Linge & consommables d'accueil.
create table public.hotel_supplies (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  unit text not null default 'pièces',
  initial_stock numeric(10,2) not null default 0 check (initial_stock >= 0),
  purchased numeric(10,2) not null default 0 check (purchased >= 0),
  used numeric(10,2) not null default 0 check (used >= 0),
  lost numeric(10,2) not null default 0 check (lost >= 0),
  stock numeric(10,2) generated always as (initial_stock + purchased - used - lost) stored,
  min_threshold numeric(10,2) not null default 0 check (min_threshold >= 0),
  created_at timestamptz not null default now()
);

-- Modèles de messages voyageurs.
create table public.hotel_message_templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  moment text not null default 'Confirmation',
  subject text not null default '',
  body text not null default '',
  created_at timestamptz not null default now()
);

create or replace function public.hotel_touch_updated_at() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
create trigger hotel_bookings_touch before update on public.hotel_bookings for each row execute function public.hotel_touch_updated_at();
create trigger hotel_settings_touch before update on public.hotel_settings for each row execute function public.hotel_touch_updated_at();
revoke execute on function public.hotel_touch_updated_at() from public, anon, authenticated;

-- Une ligne liée (séjour, saison, hébergement…) doit appartenir à la même entreprise.
create or replace function public.hotel_same_company() returns trigger language plpgsql set search_path = public as $$
declare v_company uuid;
begin
  if tg_table_name = 'hotel_bookings' then
    select company_id into v_company from public.hotel_units where id = new.unit_id;
    if v_company is distinct from new.company_id then raise exception 'Hébergement inconnu pour cet établissement.'; end if;
    if new.guest_id is not null and not exists (select 1 from public.hotel_guests where id = new.guest_id and company_id = new.company_id) then raise exception 'Voyageur inconnu pour cet établissement.'; end if;
    if new.channel_id is not null and not exists (select 1 from public.hotel_channels where id = new.channel_id and company_id = new.company_id) then raise exception 'Canal inconnu pour cet établissement.'; end if;
  elsif tg_table_name = 'hotel_rates' then
    if not exists (select 1 from public.hotel_units where id = new.unit_id and company_id = new.company_id)
       or not exists (select 1 from public.hotel_seasons where id = new.season_id and company_id = new.company_id) then
      raise exception 'Hébergement ou saison inconnu pour cet établissement.'; end if;
  elsif tg_table_name in ('hotel_booking_extras','hotel_checks') then
    if not exists (select 1 from public.hotel_bookings where id = new.booking_id and company_id = new.company_id) then raise exception 'Séjour inconnu pour cet établissement.'; end if;
  elsif tg_table_name = 'hotel_housekeeping' then
    if not exists (select 1 from public.hotel_units where id = new.unit_id and company_id = new.company_id) then raise exception 'Hébergement inconnu pour cet établissement.'; end if;
    if new.booking_id is not null and not exists (select 1 from public.hotel_bookings where id = new.booking_id and company_id = new.company_id) then raise exception 'Séjour inconnu pour cet établissement.'; end if;
  end if;
  return new;
end $$;
revoke execute on function public.hotel_same_company() from public, anon, authenticated;
create trigger hotel_bookings_company before insert or update on public.hotel_bookings for each row execute function public.hotel_same_company();
create trigger hotel_rates_company before insert or update on public.hotel_rates for each row execute function public.hotel_same_company();
create trigger hotel_booking_extras_company before insert or update on public.hotel_booking_extras for each row execute function public.hotel_same_company();
create trigger hotel_checks_company before insert or update on public.hotel_checks for each row execute function public.hotel_same_company();
create trigger hotel_housekeeping_company before insert or update on public.hotel_housekeeping for each row execute function public.hotel_same_company();

do $$ declare t text; begin
  foreach t in array array['hotel_settings','hotel_units','hotel_seasons','hotel_rates','hotel_channels','hotel_guests','hotel_extras','hotel_bookings','hotel_booking_extras','hotel_housekeeping','hotel_checks','hotel_supplies','hotel_message_templates'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_access_company(company_id, ''immo'')) with check (public.can_access_company(company_id, ''immo''))', t||'_tenant', t);
    if t <> 'hotel_settings' then execute format('create index %I on public.%I (company_id)', t||'_company_idx', t); end if;
  end loop;
end $$;
create index hotel_bookings_unit_dates_idx on public.hotel_bookings (unit_id, arrival, departure);
create index hotel_seasons_dates_idx on public.hotel_seasons (company_id, starts_on, ends_on);
