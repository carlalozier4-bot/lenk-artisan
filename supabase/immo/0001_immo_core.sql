-- LENK Immo : modules métier de la transaction immobilière (calqués sur le classeur « LENK OS comptabilité métier d'immobilier »).
-- Sécurité identique au socle : RLS via public.can_access_company(company_id, 'immo').

create table public.immo_negotiators (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  role text not null default 'Négociateur',
  retrocession_rate numeric(5,4) not null default 0.5 check (retrocession_rate between 0 and 1),
  annual_target numeric(12,2) not null default 0 check (annual_target >= 0),
  cci_attestation text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.immo_fee_scale (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  operation text not null default 'vente' check (operation in ('vente','location')),
  min_price numeric(12,2) not null default 0 check (min_price >= 0),
  max_price numeric(12,2) check (max_price is null or max_price > min_price),
  rate_ttc numeric(6,4) check (rate_ttc is null or rate_ttc between 0 and 1),
  fixed_ttc numeric(12,2) check (fixed_ttc is null or fixed_ttc >= 0),
  label text not null default '',
  created_at timestamptz not null default now(),
  check (rate_ttc is not null or fixed_ttc is not null)
);

create table public.immo_mandates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null,
  taken_on date not null default current_date,
  mandate_type text not null default 'Mandat Simple',
  property_type text not null default '',
  city text not null default '',
  address text not null default '',
  surface numeric(10,2) check (surface is null or surface >= 0),
  rooms integer check (rooms is null or rooms >= 0),
  negotiator_id uuid references public.immo_negotiators(id) on delete set null,
  seller_client_id uuid references public.clients(id) on delete set null,
  seller_name text not null default '',
  net_price numeric(14,2) not null default 0 check (net_price >= 0),
  fee_rate_ttc numeric(6,4) check (fee_rate_ttc is null or fee_rate_ttc between 0 and 1),
  fee_fixed_ttc numeric(12,2) check (fee_fixed_ttc is null or fee_fixed_ttc >= 0),
  fee_ttc numeric(14,2) generated always as (coalesce(fee_fixed_ttc, round(net_price * coalesce(fee_rate_ttc,0), 2))) stored,
  price_fai numeric(14,2) generated always as (net_price + coalesce(fee_fixed_ttc, round(net_price * coalesce(fee_rate_ttc,0), 2))) stored,
  dpe_class text not null default '',
  status text not null default '2. Mandat Actif / En Vente',
  expires_on date,
  highlights text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, ref)
);

create table public.immo_opportunities (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null,
  entered_on date not null default current_date,
  prospect_name text not null,
  client_id uuid references public.clients(id) on delete set null,
  mandate_id uuid references public.immo_mandates(id) on delete set null,
  negotiator_id uuid references public.immo_negotiators(id) on delete set null,
  stage smallint not null default 1 check (stage between 1 and 5),
  probability numeric(4,3) not null default 0.2 check (probability between 0 and 1),
  value_fai numeric(14,2) not null default 0 check (value_fai >= 0),
  estimated_fee numeric(14,2) not null default 0 check (estimated_fee >= 0),
  weighted_fee numeric(14,2) generated always as (round(estimated_fee * probability, 2)) stored,
  source text not null default '',
  last_contact date,
  next_action text not null default '',
  status text not null default 'En cours' check (status in ('En cours','Gagné / Conclu','Perdu','Abandonné')),
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

create table public.immo_appointments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null,
  starts_at timestamptz not null,
  kind text not null default 'Visite Découverte Acquéreur',
  mandate_id uuid references public.immo_mandates(id) on delete set null,
  negotiator_id uuid references public.immo_negotiators(id) on delete set null,
  parties text not null default '',
  phone text not null default '',
  place text not null default '',
  status text not null default 'Confirmé' check (status in ('À confirmer','Confirmé','Réalisé','Annulé','Reporté')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

create table public.immo_partners (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null,
  category text not null default 'Étude Notariale',
  company_name text not null,
  contact_name text not null default '',
  area text not null default '',
  phone text not null default '',
  email text not null default '',
  role text not null default '',
  usual_delay text not null default '',
  convention text not null default '',
  status text not null default 'Partenaire Agréé',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

create table public.immo_diagnostics (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null,
  mandate_id uuid references public.immo_mandates(id) on delete set null,
  diagnostician text not null default '',
  done_on date,
  dpe_class text not null default '' check (dpe_class in ('','A','B','C','D','E','F','G','Non soumis')),
  consumption_kwh numeric(8,1) check (consumption_kwh is null or consumption_kwh >= 0),
  energy_audit text not null default '',
  asbestos_lead text not null default '',
  elec_gas text not null default '',
  termites_erp text not null default '',
  carrez_surface numeric(10,2) check (carrez_surface is null or carrez_surface >= 0),
  status text not null default 'À compléter',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

create table public.immo_transactions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null,
  act_date date not null default current_date,
  mandate_id uuid references public.immo_mandates(id) on delete set null,
  operation text not null default 'Vente Immobilière',
  property_label text not null default '',
  buyer_name text not null default '',
  seller_name text not null default '',
  amount numeric(14,2) not null default 0 check (amount >= 0),
  fee_rate_ttc numeric(6,4) not null default 0 check (fee_rate_ttc between 0 and 1),
  vat_rate numeric(5,4) not null default 0.2 check (vat_rate between 0 and 1),
  fee_ttc numeric(14,2) generated always as (round(amount * fee_rate_ttc, 2)) stored,
  fee_ht numeric(14,2) generated always as (round(round(amount * fee_rate_ttc, 2) / (1 + vat_rate), 2)) stored,
  negotiator_id uuid references public.immo_negotiators(id) on delete set null,
  retrocession_rate numeric(5,4) not null default 0 check (retrocession_rate between 0 and 1),
  commission_ht numeric(14,2) generated always as (round(round(round(amount * fee_rate_ttc, 2) / (1 + vat_rate), 2) * retrocession_rate, 2)) stored,
  notary text not null default '',
  status text not null default 'En attente virement notarié',
  invoice_id uuid references public.invoices(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

-- Registre des mandats (loi Hoguet, art. 72 décret 72-678) : numérotation continue, aucune suppression,
-- seule la « suite donnée » peut être complétée une fois.
create table public.immo_hoguet_register (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  order_no integer not null,
  registered_on date not null default current_date,
  mandate_id uuid references public.immo_mandates(id) on delete set null,
  mandate_type text not null,
  property_desc text not null,
  owner_name text not null,
  property_address text not null default '',
  net_price numeric(14,2) not null default 0,
  fee_ttc numeric(14,2) not null default 0,
  negotiator_label text not null default '',
  funds_handling text not null default 'Sans maniement de fonds (Séquestre notaire)',
  expires_on date,
  outcome text,
  outcome_on date,
  created_at timestamptz not null default now(),
  unique (company_id, order_no)
);

create or replace function public.immo_hoguet_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then raise exception 'Registre des mandats : aucune ligne ne peut être supprimée (loi Hoguet).'; end if;
  if tg_op = 'INSERT' then
    select coalesce(max(order_no), 0) + 1 into new.order_no from public.immo_hoguet_register where company_id = new.company_id;
    new.outcome := nullif(new.outcome, ''); return new;
  end if;
  if (new.company_id, new.order_no, new.registered_on, new.mandate_type, new.property_desc, new.owner_name, new.property_address, new.net_price, new.fee_ttc, new.negotiator_label, new.funds_handling, new.expires_on, new.created_at)
     is distinct from (old.company_id, old.order_no, old.registered_on, old.mandate_type, old.property_desc, old.owner_name, old.property_address, old.net_price, old.fee_ttc, old.negotiator_label, old.funds_handling, old.expires_on, old.created_at) then
    raise exception 'Registre des mandats : une inscription ne peut pas être modifiée (loi Hoguet). Seule la suite donnée peut être ajoutée.';
  end if;
  if old.outcome is not null and new.outcome is distinct from old.outcome then raise exception 'La suite donnée est déjà inscrite et ne peut plus être modifiée.'; end if;
  return new;
end $$;
create trigger immo_hoguet_guard_ins before insert on public.immo_hoguet_register for each row execute function public.immo_hoguet_guard();
create trigger immo_hoguet_guard_upd before update on public.immo_hoguet_register for each row execute function public.immo_hoguet_guard();
create trigger immo_hoguet_guard_del before delete on public.immo_hoguet_register for each row execute function public.immo_hoguet_guard();
revoke execute on function public.immo_hoguet_guard() from public, anon, authenticated;

create or replace function public.immo_touch_updated_at() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
create trigger immo_mandates_touch before update on public.immo_mandates for each row execute function public.immo_touch_updated_at();
revoke execute on function public.immo_touch_updated_at() from public, anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['immo_negotiators','immo_fee_scale','immo_mandates','immo_opportunities','immo_appointments','immo_partners','immo_diagnostics','immo_transactions','immo_hoguet_register'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_access_company(company_id, ''immo'')) with check (public.can_access_company(company_id, ''immo''))', t||'_tenant', t);
    execute format('create index %I on public.%I (company_id)', t||'_company_idx', t);
  end loop;
end $$;
