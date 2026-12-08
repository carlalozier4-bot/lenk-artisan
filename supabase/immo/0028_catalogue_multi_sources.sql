-- Catalogue immobilier multi-sources : biens (clusters d'annonces), annonces par portail, historique de prix, journal d'événements, favoris.
create table if not exists public.catalog_properties (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  provider_property_id text,
  fingerprint text not null,
  transaction text not null check (transaction in ('location','achat')),
  property_type text not null,
  title text not null default '',
  city text not null default '',
  postal_code text not null default '',
  lat numeric(9,6),
  lng numeric(9,6),
  surface numeric(8,2),
  rooms smallint,
  dpe_class text check (dpe_class in ('A','B','C','D','E','F','G')),
  current_price numeric(12,2),
  first_price numeric(12,2),
  is_prestige boolean not null default false,
  photo_url text not null default '',
  status text not null default 'active' check (status in ('active','archived')),
  processing_status text not null default 'nouveau' check (processing_status in ('nouveau','a_etudier','contacte','rapproche','ignore')),
  note text not null default '',
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists catalog_properties_provider_uq on public.catalog_properties(company_id, provider_property_id) where provider_property_id is not null;
create index if not exists catalog_properties_fp_idx on public.catalog_properties(company_id, fingerprint);
create index if not exists catalog_properties_filter_idx on public.catalog_properties(company_id, status, transaction, postal_code, current_price);

create table if not exists public.catalog_listings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  property_id uuid not null references public.catalog_properties(id) on delete cascade,
  provider text not null,
  portal text not null,
  external_id text not null,
  source_url text not null default '',
  price numeric(12,2),
  surface numeric(8,2),
  rooms smallint,
  advertiser_type text check (advertiser_type in ('agence','particulier','autre')),
  advertiser_name text not null default '',
  photos jsonb not null default '[]',
  description text not null default '',
  status text not null default 'active' check (status in ('active','archived')),
  dissociated boolean not null default false,
  provider_updated_at timestamptz not null,
  last_synced_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (company_id, provider, external_id)
);
create index if not exists catalog_listings_property_idx on public.catalog_listings(property_id, status);

create table if not exists public.catalog_price_history (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  property_id uuid not null references public.catalog_properties(id) on delete cascade,
  listing_id uuid references public.catalog_listings(id) on delete set null,
  price numeric(12,2) not null,
  observed_at timestamptz not null,
  unique (listing_id, observed_at, price)
);
create index if not exists catalog_price_history_property_idx on public.catalog_price_history(property_id, observed_at);

create table if not exists public.catalog_provider_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  provider text not null,
  event_id text not null,
  event_type text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text,
  unique (company_id, provider, event_id)
);
create table if not exists public.catalog_sync_state (
  company_id uuid not null,
  provider text not null,
  cursor text,
  last_run_at timestamptz,
  last_success_at timestamptz,
  consecutive_failures smallint not null default 0,
  primary key (company_id, provider)
);
create table if not exists public.catalog_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  property_id uuid not null references public.catalog_properties(id) on delete cascade,
  company_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, property_id)
);

alter table public.catalog_properties enable row level security;
alter table public.catalog_listings enable row level security;
alter table public.catalog_price_history enable row level security;
alter table public.catalog_provider_events enable row level security;
alter table public.catalog_sync_state enable row level security;
alter table public.catalog_favorites enable row level security;
revoke all on public.catalog_properties, public.catalog_listings, public.catalog_price_history, public.catalog_provider_events, public.catalog_sync_state, public.catalog_favorites from anon;
revoke all on public.catalog_provider_events, public.catalog_sync_state from authenticated;
grant select, update on public.catalog_properties to authenticated;
grant select on public.catalog_listings, public.catalog_price_history to authenticated;
grant select, insert, delete on public.catalog_favorites to authenticated;
grant all on public.catalog_properties, public.catalog_listings, public.catalog_price_history, public.catalog_provider_events, public.catalog_sync_state, public.catalog_favorites to service_role;
drop policy if exists catalog_properties_agency on public.catalog_properties;
create policy catalog_properties_agency on public.catalog_properties for all to authenticated
  using (public.can_access_company(company_id, 'immo')) with check (public.can_access_company(company_id, 'immo'));
drop policy if exists catalog_listings_agency on public.catalog_listings;
create policy catalog_listings_agency on public.catalog_listings for select to authenticated
  using (public.can_access_company(company_id, 'immo'));
drop policy if exists catalog_price_history_agency on public.catalog_price_history;
create policy catalog_price_history_agency on public.catalog_price_history for select to authenticated
  using (public.can_access_company(company_id, 'immo'));
drop policy if exists catalog_favorites_own on public.catalog_favorites;
create policy catalog_favorites_own on public.catalog_favorites for all to authenticated
  using (user_id = auth.uid() and public.can_access_company(company_id, 'immo'))
  with check (user_id = auth.uid() and public.can_access_company(company_id, 'immo'));
