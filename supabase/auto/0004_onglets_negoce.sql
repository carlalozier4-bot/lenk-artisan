-- LENK OS Automobile : dépôt-vente, essais clients, annonces, prospects acheteurs, gestion de parc, mandats d'accompagnement.
-- Même sécurité que les autres tables auto_* : RLS par entreprise, lignes liées de la même entreprise.

-- Dépôt-vente : contrat avec le déposant (le véhicule reste sa propriété jusqu'à la vente).
create table public.auto_consignments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null default '',                     -- DEP-AAAA-NNN
  vehicle_id uuid references public.auto_vehicles(id) on delete set null,
  depositor_id uuid references public.auto_parties(id) on delete set null,
  depositor_name text not null default '',
  signed_on date not null default current_date,
  ends_on date,
  net_price numeric(12,2) not null default 0 check (net_price >= 0),          -- prix net revenant au déposant
  commission_mode text not null default 'Forfait' check (commission_mode in ('Forfait','Pourcentage')),
  commission_value numeric(12,2) not null default 0 check (commission_value >= 0),
  fees numeric(12,2) not null default 0 check (fees >= 0),                    -- frais refacturés (préparation, CT…)
  status text not null default 'En cours' check (status in ('En cours','Vendu','Restitué','Expiré')),
  paid_on date,                                     -- date du reversement au déposant
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

-- Essais clients (véhicule sous carte W garage).
create table public.auto_test_drives (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  vehicle_id uuid not null references public.auto_vehicles(id) on delete cascade,
  customer_id uuid references public.auto_parties(id) on delete set null,
  customer_name text not null default '',
  driven_on date not null default current_date,
  time_slot text not null default '',
  license_number text not null default '',
  license_checked boolean not null default false,
  w_plate text not null default '',                 -- n° de la carte W garage utilisée
  km_out integer check (km_out is null or km_out >= 0),
  km_in integer check (km_in is null or km_in >= 0),
  seller text not null default '',
  outcome text not null default 'Prévu' check (outcome in ('Prévu','Réalisé','Annulé','Intéressé','Commande')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  check (km_in is null or km_out is null or km_in >= km_out)
);

-- Annonces (Leboncoin, La Centrale, site…).
create table public.auto_listings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  vehicle_id uuid not null references public.auto_vehicles(id) on delete cascade,
  platform text not null default 'Leboncoin',
  title text not null default '',
  description text not null default '',
  price numeric(12,2) check (price is null or price >= 0),
  status text not null default 'Brouillon' check (status in ('Brouillon','Publiée','Retirée')),
  published_on date,
  url text not null default '',
  views integer check (views is null or views >= 0),
  contacts integer check (contacts is null or contacts >= 0),
  created_at timestamptz not null default now()
);

-- Prospects acheteurs : ce qu'ils cherchent, rapproché du stock.
create table public.auto_leads (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  phone text not null default '',
  email text not null default '',
  source text not null default '',
  wanted_make text not null default '',
  wanted_model text not null default '',
  energy text not null default '',
  gearbox text not null default '',
  budget_max numeric(12,2) check (budget_max is null or budget_max >= 0),
  max_mileage integer check (max_mileage is null or max_mileage >= 0),
  min_year integer check (min_year is null or min_year between 1950 and 2100),
  trade_in boolean not null default false,          -- véhicule à reprendre
  status text not null default 'Nouveau' check (status in ('Nouveau','À relancer','Essai prévu','Commande','Perdu')),
  next_action_on date,
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- Gestion de parc : véhicules suivis pour le compte de clients (entreprises, flottes).
create table public.auto_fleet (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  client_id uuid references public.auto_parties(id) on delete set null,
  client_name text not null default '',
  plate text not null default '',
  vin text not null default '',
  make text not null default '',
  model text not null default '',
  driver text not null default '',
  contract text not null default 'Propriété' check (contract in ('Propriété','LLD','LOA','Crédit-bail','Location courte durée')),
  contract_ends_on date,
  mileage integer check (mileage is null or mileage >= 0),
  next_service_on date,
  next_ct_on date,
  insurance_ends_on date,
  monthly_fee numeric(10,2) check (monthly_fee is null or monthly_fee >= 0),  -- honoraires de gestion facturés
  status text not null default 'Actif' check (status in ('Actif','À renouveler','Restitué','Vendu')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- Mandats d'accompagnement (mandataire / courtage) : recherche ou vente pour le compte d'un client.
create table public.auto_mandates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null default '',                     -- MAN-AAAA-NNN
  kind text not null default 'Recherche' check (kind in ('Recherche','Vente','Import','Accompagnement achat')),
  client_id uuid references public.auto_parties(id) on delete set null,
  client_name text not null default '',
  signed_on date not null default current_date,
  ends_on date,
  vehicle_wanted text not null default '',
  budget numeric(12,2) check (budget is null or budget >= 0),
  fee_mode text not null default 'Forfait' check (fee_mode in ('Forfait','Pourcentage')),
  fee_value numeric(12,2) not null default 0 check (fee_value >= 0),
  deposit numeric(12,2) not null default 0 check (deposit >= 0),
  vehicle_id uuid references public.auto_vehicles(id) on delete set null,
  status text not null default 'En cours' check (status in ('En cours','Véhicule trouvé','Livré','Annulé')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

create trigger auto_consignments_ref before insert on public.auto_consignments for each row execute function public.auto_assign_ref('DEP', 'signed_on');
create trigger auto_mandates_ref before insert on public.auto_mandates for each row execute function public.auto_assign_ref('MAN', 'signed_on');

-- Lignes liées de la même entreprise (véhicule et tiers facultatifs selon la table).
create or replace function public.auto_same_company_ext() returns trigger language plpgsql set search_path = public as $$
declare j jsonb := to_jsonb(new); k text;
begin
  if (j ->> 'vehicle_id') is not null and not exists (select 1 from public.auto_vehicles where id = (j ->> 'vehicle_id')::uuid and company_id = new.company_id) then
    raise exception 'Véhicule inconnu pour cette entreprise.'; end if;
  foreach k in array array['depositor_id','customer_id','client_id'] loop
    if (j ->> k) is not null and not exists (select 1 from public.auto_parties where id = (j ->> k)::uuid and company_id = new.company_id) then
      raise exception 'Tiers inconnu pour cette entreprise.'; end if;
  end loop;
  return new;
end $$;
revoke execute on function public.auto_same_company_ext() from public, anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['auto_consignments','auto_test_drives','auto_listings','auto_leads','auto_fleet','auto_mandates'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.auto_same_company_ext()', t||'_company', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_access_company(company_id, ''immo'')) with check (public.can_access_company(company_id, ''immo''))', t||'_tenant', t);
    execute format('create index %I on public.%I (company_id)', t||'_company_idx', t);
  end loop;
end $$;
