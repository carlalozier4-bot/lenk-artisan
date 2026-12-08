-- LENK OS Automobile : négoce de véhicules d'occasion (VO), calqué sur le classeur
-- « LENK OS ERP — Négoce Automobile & VO ».
-- Sécurité identique au socle : RLS via public.can_access_company(company_id, 'immo')
-- ('immo' est la clé interne de permission « module métier » héritée du socle ; elle ne s'affiche nulle part).
-- Règle « un chiffre, une source » : frais d'atelier, coût de revient et marges sont calculés par la base.

-- Réglages du négoce (une ligne par entreprise).
create table public.auto_settings (
  company_id uuid primary key references public.companies(id) on delete cascade,
  trade_name text not null default '',
  police_receipt text not null default '',          -- récépissé de déclaration en préfecture (Cerfa 11733*02)
  showroom_address text not null default '',
  siv_fee numeric(10,2) not null default 90 check (siv_fee >= 0),              -- forfait démarche carte grise facturé
  vat_on_margin boolean not null default true,      -- régime TVA sur marge (art. 297 A CGI)
  urssaf_rate numeric(6,4) not null default 0.123 check (urssaf_rate between 0 and 1),
  cfp_rate numeric(6,4) not null default 0.001 check (cfp_rate between 0 and 1),
  stock_alert_days integer not null default 60 check (stock_alert_days between 1 and 720),
  rotation_target_days integer not null default 45 check (rotation_target_days between 1 and 720),
  cash_limit numeric(10,2) not null default 1000 check (cash_limit >= 0),
  quote_validity_days integer not null default 15 check (quote_validity_days between 1 and 120),
  legal_mention text not null default 'Régime particulier – Biens d''occasion – TVA sur la marge (art. 297 A du CGI)',
  updated_at timestamptz not null default now()
);

-- Fichier des tiers : acquéreurs, cédants, fournisseurs, prestataires d'atelier.
create table public.auto_parties (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null default '',
  relation text not null default 'Acquéreur VO',
  name text not null,
  legal_status text not null default 'Particulier',
  id_document text not null default '',             -- CNI / passeport / SIRET (registre de police)
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  city text not null default '',
  siv_status text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

-- Livre de police & stock VO (registre des objets mobiliers, art. 321-7 Code pénal).
create table public.auto_vehicles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null default '',                     -- N° de police VO-AAAA-NNN
  entry_kind text not null default 'Achat VO' check (entry_kind in ('Achat VO','Reprise VO','Dépôt-vente','Import UE')),
  entry_date date not null default current_date,
  plate text not null default '',
  vin text not null default '',
  make text not null default '',
  model text not null default '',
  version text not null default '',
  first_registration date,
  mileage integer check (mileage is null or mileage >= 0),
  energy text not null default '',
  gearbox text not null default '',
  source_channel text not null default '',
  supplier_id uuid references public.auto_parties(id) on delete set null,
  supplier_identity text not null default '',       -- identité & justificatif du vendeur (obligatoire au registre)
  purchase_payment text not null default '',
  purchase_price numeric(12,2) not null default 0 check (purchase_price >= 0),
  workshop_costs numeric(12,2) not null default 0,  -- tenu à jour depuis auto_costs
  cost_price numeric(12,2) generated always as (purchase_price + workshop_costs) stored,
  asking_price numeric(12,2) check (asking_price is null or asking_price >= 0),
  status text not null default 'En stock - Dispo' check (status in ('En transit / Arrivage','En préparation atelier','En stock - Dispo','Réservé (Acompte)','Vendu / Livré','Annulé / Restitué')),
  ct_date date,                                     -- date du dernier contrôle technique
  sale_date date,
  buyer_id uuid references public.auto_parties(id) on delete set null,
  buyer_identity text not null default '',
  sale_price numeric(12,2) check (sale_price is null or sale_price >= 0),
  gross_margin numeric(12,2) generated always as (sale_price - purchase_price) stored,
  net_margin numeric(12,2) generated always as (sale_price - purchase_price - workshop_costs) stored,
  siv_status text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, ref),
  check (sale_date is null or sale_date >= entry_date)
);

-- Frais de remise en état & atelier (coût de revient).
create table public.auto_costs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null default '',                     -- INT-AAAA-NNN
  done_on date not null default current_date,
  vehicle_id uuid not null references public.auto_vehicles(id) on delete cascade,
  kind text not null default '',
  provider text not null default '',
  supplier_invoice text not null default '',
  amount_ttc numeric(12,2) not null default 0 check (amount_ttc >= 0),
  payment_status text not null default 'À payer' check (payment_status in ('À payer','Payé')),
  details text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

-- Ventes, acomptes et bons de commande VO.
create table public.auto_sales (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null default '',                     -- FAC-AAAA-NNN
  sold_on date not null default current_date,
  op_type text not null default 'Vente VO' check (op_type in ('Bon de commande','Acompte réservation','Vente VO','Facture frais SIV')),
  vehicle_id uuid not null references public.auto_vehicles(id) on delete restrict,
  buyer_id uuid references public.auto_parties(id) on delete set null,
  buyer_name text not null default '',
  vehicle_price numeric(12,2) not null default 0 check (vehicle_price >= 0),
  siv_fee numeric(10,2) not null default 0 check (siv_fee >= 0),
  total_ttc numeric(12,2) generated always as (vehicle_price + siv_fee) stored,
  deposit numeric(12,2) not null default 0 check (deposit >= 0),
  payment_mode text not null default '',
  cash_amount numeric(12,2) not null default 0 check (cash_amount >= 0),
  warranty text not null default '',
  status text not null default 'En attente' check (status in ('En attente','Acompte reçu','Payée','Annulée')),
  invoice_id uuid,
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

-- Démarches carte grise & SIV (DA sous 15 jours, changement de titulaire, non-gage…).
create table public.auto_siv (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  vehicle_id uuid not null references public.auto_vehicles(id) on delete cascade,
  kind text not null default 'Déclaration d''achat (DA)',
  due_on date,
  done_on date,
  status text not null default 'À faire' check (status in ('À faire','En cours','Validée','Refusée')),
  ants_ref text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- Suivi des garanties VO (légale de conformité et commerciales).
create table public.auto_warranties (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  vehicle_id uuid not null references public.auto_vehicles(id) on delete cascade,
  kind text not null default 'Garantie Légale 3 mois (M/B)',
  starts_on date not null default current_date,
  months integer not null default 3 check (months between 0 and 120),
  ends_on date,
  status text not null default 'Active' check (status in ('Active','Expirée','Sinistre en cours','Clôturée')),
  claim_notes text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- Calculs et cohérence ----------

-- Référence automatique par entreprise : PREFIXE-AAAA-NNN (tg_argv[0] = préfixe, tg_argv[1] = colonne de date).
create or replace function public.auto_assign_ref() returns trigger language plpgsql set search_path = public as $$
declare v_year text; v_n integer; v_prefix text := tg_argv[0];
begin
  if coalesce(new.ref, '') <> '' then return new; end if;
  v_year := to_char(coalesce((to_jsonb(new) ->> tg_argv[1])::date, current_date), 'YYYY');
  perform pg_advisory_xact_lock(hashtext(tg_table_name || new.company_id::text));
  execute format(
    'select coalesce(max(nullif(split_part(ref, ''-'', 3), '''')::int), 0) + 1 from public.%I where company_id = $1 and ref like $2',
    tg_table_name) into v_n using new.company_id, v_prefix || '-' || v_year || '-%';
  new.ref := v_prefix || '-' || v_year || '-' || lpad(v_n::text, 3, '0');
  return new;
end $$;
revoke execute on function public.auto_assign_ref() from public, anon, authenticated;
create trigger auto_vehicles_ref before insert on public.auto_vehicles for each row execute function public.auto_assign_ref('VO', 'entry_date');
create trigger auto_costs_ref before insert on public.auto_costs for each row execute function public.auto_assign_ref('INT', 'done_on');
create trigger auto_sales_ref before insert on public.auto_sales for each row execute function public.auto_assign_ref('FAC', 'sold_on');
create trigger auto_parties_ref before insert on public.auto_parties for each row execute function public.auto_assign_ref('CLI', 'created_at');

-- Une ligne liée doit appartenir à la même entreprise.
create or replace function public.auto_same_company() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'auto_vehicles' then
    if new.supplier_id is not null and not exists (select 1 from public.auto_parties where id = new.supplier_id and company_id = new.company_id) then raise exception 'Fournisseur inconnu pour cette entreprise.'; end if;
    if new.buyer_id is not null and not exists (select 1 from public.auto_parties where id = new.buyer_id and company_id = new.company_id) then raise exception 'Acquéreur inconnu pour cette entreprise.'; end if;
  else
    if not exists (select 1 from public.auto_vehicles where id = new.vehicle_id and company_id = new.company_id) then raise exception 'Véhicule inconnu pour cette entreprise.'; end if;
    if tg_table_name = 'auto_sales' then
      if (to_jsonb(new) ->> 'buyer_id') is not null and not exists (select 1 from public.auto_parties where id = (to_jsonb(new) ->> 'buyer_id')::uuid and company_id = new.company_id) then raise exception 'Acquéreur inconnu pour cette entreprise.'; end if;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.auto_same_company() from public, anon, authenticated;
create trigger auto_vehicles_company before insert or update on public.auto_vehicles for each row execute function public.auto_same_company();
create trigger auto_costs_company before insert or update on public.auto_costs for each row execute function public.auto_same_company();
create trigger auto_sales_company before insert or update on public.auto_sales for each row execute function public.auto_same_company();
create trigger auto_siv_company before insert or update on public.auto_siv for each row execute function public.auto_same_company();
create trigger auto_warranties_company before insert or update on public.auto_warranties for each row execute function public.auto_same_company();

-- Frais d'atelier d'un véhicule = somme de ses interventions (coût de revient toujours juste).
create or replace function public.auto_refresh_workshop() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op in ('UPDATE','DELETE') then
    update public.auto_vehicles v set workshop_costs = coalesce((select sum(amount_ttc) from public.auto_costs c where c.vehicle_id = v.id), 0) where v.id = old.vehicle_id;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    update public.auto_vehicles v set workshop_costs = coalesce((select sum(amount_ttc) from public.auto_costs c where c.vehicle_id = v.id), 0) where v.id = new.vehicle_id;
  end if;
  return null;
end $$;
revoke execute on function public.auto_refresh_workshop() from public, anon, authenticated;
create trigger auto_costs_workshop after insert or update or delete on public.auto_costs for each row execute function public.auto_refresh_workshop();

-- Une vente payée ou un acompte met à jour le livre de police (statut, date, acquéreur, prix de vente).
create or replace function public.auto_sync_sale() returns trigger language plpgsql set search_path = public as $$
begin
  if new.op_type in ('Vente VO','Acompte réservation','Bon de commande') and new.status <> 'Annulée' then
    update public.auto_vehicles set
      status = case when new.status = 'Payée' and new.op_type = 'Vente VO' then 'Vendu / Livré'
                    when status in ('Vendu / Livré') then status else 'Réservé (Acompte)' end,
      sale_date = case when new.status = 'Payée' and new.op_type = 'Vente VO' then new.sold_on else sale_date end,
      sale_price = new.vehicle_price,
      buyer_id = coalesce(new.buyer_id, buyer_id),
      buyer_identity = case when new.buyer_name <> '' then new.buyer_name else buyer_identity end,
      updated_at = now()
    where id = new.vehicle_id and company_id = new.company_id;
  end if;
  return null;
end $$;
revoke execute on function public.auto_sync_sale() from public, anon, authenticated;
create trigger auto_sales_sync after insert or update on public.auto_sales for each row execute function public.auto_sync_sale();

-- Démarche SIV : échéance de la déclaration d'achat = date d'entrée + 15 jours (art. R. 322-4 Code de la route).
-- Garantie : date de fin calculée depuis le début et la durée.
create or replace function public.auto_defaults() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'auto_siv' then
    if new.due_on is null and new.kind ilike 'Déclaration d''achat%' then
      select entry_date + 15 into new.due_on from public.auto_vehicles where id = new.vehicle_id;
    end if;
    if new.done_on is not null and new.status in ('À faire','En cours') then new.status := 'Validée'; end if;
  elsif tg_table_name = 'auto_warranties' then
    new.ends_on := (new.starts_on + make_interval(months => new.months))::date;
  elsif tg_table_name = 'auto_vehicles' then
    new.updated_at := now();
  end if;
  return new;
end $$;
revoke execute on function public.auto_defaults() from public, anon, authenticated;
create trigger auto_siv_defaults before insert or update on public.auto_siv for each row execute function public.auto_defaults();
create trigger auto_warranties_defaults before insert or update on public.auto_warranties for each row execute function public.auto_defaults();
create trigger auto_vehicles_touch before update on public.auto_vehicles for each row execute function public.auto_defaults();

-- À l'entrée d'un véhicule acheté ou repris, la déclaration d'achat est ajoutée d'office aux démarches.
create or replace function public.auto_vehicle_created() returns trigger language plpgsql set search_path = public as $$
begin
  if new.entry_kind in ('Achat VO','Reprise VO','Import UE') then
    insert into public.auto_siv (company_id, vehicle_id, kind) values (new.company_id, new.id, 'Déclaration d''achat (DA)');
  end if;
  return null;
end $$;
revoke execute on function public.auto_vehicle_created() from public, anon, authenticated;
create trigger auto_vehicles_created after insert on public.auto_vehicles for each row execute function public.auto_vehicle_created();

create or replace function public.auto_touch_settings() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
revoke execute on function public.auto_touch_settings() from public, anon, authenticated;
create trigger auto_settings_touch before update on public.auto_settings for each row execute function public.auto_touch_settings();

-- ---------- Sécurité ----------
do $$ declare t text; begin
  foreach t in array array['auto_settings','auto_parties','auto_vehicles','auto_costs','auto_sales','auto_siv','auto_warranties'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_access_company(company_id, ''immo'')) with check (public.can_access_company(company_id, ''immo''))', t||'_tenant', t);
    if t <> 'auto_settings' then execute format('create index %I on public.%I (company_id)', t||'_company_idx', t); end if;
  end loop;
end $$;
create index auto_vehicles_status_idx on public.auto_vehicles (company_id, status);
create index auto_costs_vehicle_idx on public.auto_costs (vehicle_id);
create index auto_sales_vehicle_idx on public.auto_sales (vehicle_id);
create index auto_siv_vehicle_idx on public.auto_siv (vehicle_id);
create index auto_warranties_vehicle_idx on public.auto_warranties (vehicle_id);
