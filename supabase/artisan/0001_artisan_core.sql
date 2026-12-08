-- LENK OS Artisans & Créateurs : fabrication artisanale et vente (bougies, savons, bijoux, céramique, couture…),
-- calqué sur le classeur « Petit théâtre de cire - Gestion (LENK OS) » et ses deux scripts Apps Script
-- (menu Gestion + réservations du site).
-- Sécurité identique au socle : RLS via public.can_access_company(company_id, 'immo')
-- ('immo' est la clé interne de permission « module métier » héritée du socle ; elle ne s'affiche nulle part).
-- Règle « un chiffre, une source » : stock, coût de revient, marges, CA et URSSAF sont calculés par la base.

-- ---------- Réglages (onglet Paramètres) ----------
create table public.art_settings (
  company_id uuid primary key references public.companies(id) on delete cascade,
  trade_name text not null default '',
  tagline text not null default '',
  sales_start_on date,                                   -- date de début des ventes (points d'étape)
  start_budget numeric(12,2) not null default 0 check (start_budget >= 0),
  monthly_net_goal numeric(12,2) not null default 0 check (monthly_net_goal >= 0),
  urssaf_rate numeric(6,4) not null default 0.123 check (urssaf_rate between 0 and 1),   -- vente de marchandises
  acre boolean not null default false,
  acre_rate numeric(6,4) not null default 0.093 check (acre_rate between 0 and 1),
  cfp_rate numeric(6,4) not null default 0.003 check (cfp_rate between 0 and 1),         -- formation pro, artisan
  cma_rate numeric(6,4) not null default 0.0037 check (cma_rate between 0 and 1),        -- taxe chambre des métiers
  vl boolean not null default false,                                                       -- versement libératoire
  vl_rate numeric(6,4) not null default 0.01 check (vl_rate between 0 and 1),
  micro_ceiling numeric(12,2) not null default 203100 check (micro_ceiling >= 0),
  vat_mention text not null default 'TVA non applicable, art. 293 B du CGI',
  shipping_cost numeric(10,2) not null default 5.99 check (shipping_cost >= 0),            -- port moyen réel
  stock_alert numeric(10,2) not null default 1 check (stock_alert >= 0),
  opening_balance numeric(12,2),
  opening_balance_on date,
  auto_invoice boolean not null default false,          -- la facture part dès que la commande passe en « Payé »
  morning_summary boolean not null default false,       -- résumé du matin vers 8 h
  notify_email text not null default '',                 -- où être prévenue des commandes (vide = e-mail du compte)
  payment_provider text not null default '',
  public_slug text unique check (public_slug is null or public_slug ~ '^[a-z0-9-]{3,60}$'),
  public_enabled boolean not null default false,        -- la boutique / le site peut réserver
  invoice_footer text not null default '',
  updated_at timestamptz not null default now()
);

-- Taux total prélevé sur le CA encaissé (cotisations + CFP + CMA + versement libératoire).
create or replace function public.art_total_rate(s public.art_settings) returns numeric language sql immutable as $$
  select (case when s.acre then s.acre_rate else s.urssaf_rate end) + s.cfp_rate + s.cma_rate + (case when s.vl then s.vl_rate else 0 end)
$$;

-- ---------- Points d'étape (critères d'arrêt) ----------
create table public.art_milestones (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  label text not null,
  due_on date not null,
  target_units integer not null check (target_units >= 0),
  decision text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- Clientes (CRM) ----------
create table public.art_customers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null default '',
  first_name text not null default '',
  last_name text not null default '',
  email text not null default '',
  phone text not null default '',
  address text not null default '',
  city text not null default '',                       -- code postal et ville
  channel text not null default '',                    -- canal d'arrivée
  status text not null default 'Cliente' check (status in ('Prospect','Cliente','Fidèle','Inactive')),
  first_contact_on date not null default current_date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);
create unique index art_customers_email_idx on public.art_customers (company_id, lower(email)) where email <> '';

-- ---------- Catalogue (coffrets, produits, accessoires) ----------
create table public.art_products (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null,                                   -- code court, ex. RR, ZE
  slug text not null default '',                       -- identifiant pour le site, ex. rideau-rouge
  name text not null,
  kind text not null default 'Coffret' check (kind in ('Coffret','Produit','Accessoire','Sur mesure')),
  form text not null default '',                       -- moule / forme
  main_scent text not null default '',                 -- parfum principal
  components text not null default '',                 -- autres pièces (fondants, parfums distincts…)
  launch_stock integer not null default 0 check (launch_stock >= 0),
  price_ttc numeric(10,2) check (price_ttc is null or price_ttc >= 0),
  tooling_share numeric(10,2) not null default 0 check (tooling_share >= 0), -- part des moules et du matériel par exemplaire
  payment_link text not null default '',
  limited_edition boolean not null default false,
  on_sale boolean not null default true,               -- proposé au formulaire et au site
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);
create unique index art_products_slug_idx on public.art_products (company_id, slug) where slug <> '';

-- ---------- Matières (stock de cire, parfums, mèches, emballages…) ----------
create table public.art_materials (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null,                                   -- ex. CIRE, MECHE-ECO6
  name text not null,
  category text not null default 'Autre',
  supplier text not null default '',
  unit text not null default 'g' check (unit in ('g','kg','ml','L','cm','m','pièce')),
  alert_threshold numeric(12,2) check (alert_threshold is null or alert_threshold >= 0),
  sds_ref text not null default '',                    -- fiche de données de sécurité (parfums)
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

-- ---------- Fabrication (coulées / lots) ----------
create table public.art_batches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null default '',                        -- N° de lot LOT-AAAA-NNN
  made_on date not null default current_date,
  product_id uuid not null references public.art_products(id) on delete restrict,
  units integer not null check (units > 0),
  scent_cold smallint check (scent_cold between 1 and 5),
  scent_hot smallint check (scent_hot between 1 and 5),
  safety_ok boolean,                                   -- flamme, chaleur, fumée OK ?
  ready boolean not null default false,                -- prêt à vendre
  stock_deducted_on date,                              -- matières retirées du stock le
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);

-- ---------- Recettes : ce qu'un exemplaire consomme (prix de revient + déduction du stock) ----------
create table public.art_recipe_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  product_id uuid not null references public.art_products(id) on delete cascade,
  material_id uuid not null references public.art_materials(id) on delete restrict,
  part text not null default 'Pièce principale',       -- Bougie, Fondants, Emballage…
  quantity numeric(12,3) not null check (quantity > 0), -- par exemplaire, dans l'unité de la matière
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- Mouvements de stock (journal) ----------
create table public.art_stock_moves (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  moved_on date not null default current_date,
  material_id uuid not null references public.art_materials(id) on delete restrict,
  kind text not null check (kind in ('Entrée','Sortie','Ajustement +','Ajustement -')),
  quantity numeric(12,3) not null check (quantity > 0),
  paid numeric(12,2) check (paid is null or paid >= 0), -- prix payé (entrées), port compris
  reason text not null default '',                     -- motif / n° de lot / commande fournisseur
  batch_id uuid references public.art_batches(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------- Tests de combustion / contrôles qualité ----------
create table public.art_quality_tests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  tested_on date not null default current_date,
  batch_id uuid references public.art_batches(id) on delete set null,
  product_id uuid references public.art_products(id) on delete set null,
  wick text not null default '',
  diameter_cm numeric(6,2) check (diameter_cm is null or diameter_cm > 0),
  hours numeric(6,2) check (hours is null or hours >= 0),
  melt_pool_cm numeric(6,2) check (melt_pool_cm is null or melt_pool_cm >= 0),
  flame_cm numeric(6,2) check (flame_cm is null or flame_cm >= 0),
  black_smoke boolean not null default false,
  mushrooming boolean not null default false,          -- champignon sur la mèche
  dripping boolean not null default false,             -- cire qui coule sur les côtés
  scent_cold smallint check (scent_cold between 1 and 5),
  scent_hot smallint check (scent_hot between 1 and 5),
  decision text not null default '' check (decision in ('','Mèche validée','Mèche plus grosse','Mèche plus petite','Changer de parfum ou de dosage','Refaire un essai')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- Étiquettes CLP (mentions de sécurité par produit) ----------
create table public.art_labels (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  product_id uuid not null references public.art_products(id) on delete cascade,
  signal_word text not null default '' check (signal_word in ('','Attention','Danger')),
  pictograms text not null default '',                 -- ex. SGH07, SGH09
  hazard_statements text not null default '',          -- mentions H
  precautionary_statements text not null default '',   -- conseils P
  allergens text not null default '',                  -- substances sensibilisantes à nommer
  ufi text not null default '',
  supplier_sds text not null default '',               -- source : fiche de données de sécurité
  checked_on date,
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- Commandes ----------
create table public.art_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  ref text not null default '',                        -- CMD-AAAA-NNN
  ordered_on date not null default current_date,
  customer_id uuid references public.art_customers(id) on delete set null,
  product_id uuid references public.art_products(id) on delete restrict,
  quantity integer not null default 1 check (quantity > 0),
  unit_price numeric(10,2) check (unit_price is null or unit_price >= 0),
  discount numeric(10,2) not null default 0 check (discount >= 0),
  shipping_billed numeric(10,2) not null default 0 check (shipping_billed >= 0),
  total_ttc numeric(12,2) generated always as (greatest(coalesce(unit_price, 0) * quantity - discount + shipping_billed, 0)) stored,
  accessories text not null default '',
  payment_status text not null default 'En attente' check (payment_status in ('En attente','Payé','Remboursé','Annulée')),
  paid_on date,
  payment_method text not null default '',
  channel text not null default '',
  status text not null default 'À préparer' check (status in ('À préparer','Prête','Expédiée','Remise en main propre','Livrée','Annulée')),
  shipped_on date,
  tracking text not null default '',
  shipping_real numeric(10,2) check (shipping_real is null or shipping_real >= 0),
  invoice_number text,                                  -- attribué une seule fois, au paiement
  invoice_sent_on date,
  reservation_id uuid,
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, ref)
);
create unique index art_orders_invoice_idx on public.art_orders (company_id, invoice_number) where invoice_number is not null;

-- ---------- Réservations du site (précommandes et liste d'attente) ----------
create table public.art_reservations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('Précommande','Liste d''attente')),
  product_id uuid references public.art_products(id) on delete set null,
  quantity integer check (quantity is null or quantity between 1 and 5),
  first_name text not null default '',
  last_name text not null default '',
  email text not null,
  phone text not null default '',
  address text not null default '',
  city text not null default '',
  gift_for text not null default '',                   -- « Pour » (carte)
  message text not null default '',
  accessories text not null default '',                -- accessoires ajoutés (noms, séparés par des virgules)
  source text not null default 'Site' check (source in ('Site','Formulaire','Saisie')),
  status text not null default 'Nouvelle' check (status in ('Nouvelle','Lien de paiement envoyé','Payée','Transformée en commande','Annulée')),
  order_id uuid references public.art_orders(id) on delete set null,
  note text not null default ''
);
alter table public.art_orders add constraint art_orders_reservation_fk foreign key (reservation_id) references public.art_reservations(id) on delete set null;

-- ---------- Demandes de devis (sur mesure, événements) ----------
create table public.art_quote_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  created_at timestamptz not null default now(),
  request text not null default '',                    -- Sur mesure / Événement
  occasion text not null default '',
  wished_on date,
  pieces integer not null default 1 check (pieces > 0),
  idea text not null default '',
  budget text not null default '',
  first_name text not null default '',
  email text not null,
  status text not null default 'Nouvelle' check (status in ('Nouvelle','En discussion','Devis envoyé','Acompte reçu','Acceptée','Refusée','Annulée')),
  quote_amount numeric(10,2) check (quote_amount is null or quote_amount >= 0),
  deposit_received numeric(10,2) check (deposit_received is null or deposit_received >= 0),
  note text not null default ''
);

-- ---------- Dépenses (registre des achats) ----------
create table public.art_expenses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  spent_on date not null default current_date,
  supplier text not null default '',
  category text not null default 'Autre',
  description text not null default '',
  amount_ttc numeric(12,2) not null check (amount_ttc >= 0),
  payment_method text not null default '',
  receipt_filed boolean not null default false,
  supplier_invoice text not null default '',
  receipt_url text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- Charges fixes ----------
create table public.art_fixed_costs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  supplier text not null default '',
  amount numeric(10,2) check (amount is null or amount >= 0),
  frequency text not null default 'Mensuelle' check (frequency in ('Mensuelle','Trimestrielle','Semestrielle','Annuelle')),
  monthly numeric(10,2) generated always as (round(coalesce(amount, 0) / case frequency when 'Mensuelle' then 1 when 'Trimestrielle' then 3 when 'Semestrielle' then 6 else 12 end, 2)) stored,
  since_on date,
  active boolean not null default true,
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- Réseaux sociaux ----------
create table public.art_posts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  planned_on date not null,
  planned_at time,
  network text not null default 'Instagram et TikTok',
  format text not null default '',
  product_id uuid references public.art_products(id) on delete set null,
  hook text not null default '',                       -- sujet / accroche
  caption text not null default '',
  status text not null default 'Idée' check (status in ('Idée','À tourner','À monter','Prête','Publiée','Annulée')),
  link text not null default '',
  views integer check (views is null or views >= 0),
  likes integer check (likes is null or likes >= 0),
  comments integer check (comments is null or comments >= 0),
  shares integer check (shares is null or shares >= 0),
  saves integer check (saves is null or saves >= 0),
  followers_gained integer,
  engagement numeric(8,4) generated always as (case when coalesce(views, 0) > 0 then (coalesce(likes,0)+coalesce(comments,0)+coalesce(shares,0)+coalesce(saves,0))::numeric / views end) stored,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table public.art_followers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  noted_on date not null default current_date,
  instagram integer check (instagram is null or instagram >= 0),
  tiktok integer check (tiktok is null or tiktok >= 0),
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, noted_on)
);

-- ---------- Publicités ----------
create table public.art_ads (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  platform text not null default '',
  product_id uuid references public.art_products(id) on delete set null,
  objective text not null default '',
  starts_on date,
  ends_on date,
  budget numeric(10,2) check (budget is null or budget >= 0),
  spent numeric(10,2) check (spent is null or spent >= 0),
  impressions integer check (impressions is null or impressions >= 0),
  clicks integer check (clicks is null or clicks >= 0),
  orders integer check (orders is null or orders >= 0),
  revenue numeric(10,2) check (revenue is null or revenue >= 0),
  ctr numeric(8,4) generated always as (case when coalesce(impressions,0) > 0 then coalesce(clicks,0)::numeric / impressions end) stored,
  cost_per_order numeric(10,2) generated always as (case when coalesce(orders,0) > 0 then round(coalesce(spent,0) / orders, 2) end) stored,
  roas numeric(8,2) generated always as (case when coalesce(spent,0) > 0 then round(coalesce(revenue,0) / spent, 2) end) stored,
  status text not null default 'Idée' check (status in ('Idée','Prête','En cours','Terminée','Arrêtée')),
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- À faire ----------
create table public.art_tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  title text not null,
  category text not null default '',
  due_on date,
  priority text not null default 'Normale' check (priority in ('Haute','Normale','Basse')),
  status text not null default 'À faire' check (status in ('À faire','En cours','Fait','Abandonné')),
  done_on date,
  notes text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- URSSAF : suivi des déclarations mensuelles (montants calculés par la vue) ----------
create table public.art_urssaf (
  company_id uuid not null references public.companies(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  declared_on date,
  paid_on date,
  notes text not null default '',
  primary key (company_id, month)
);

-- =====================================================================
-- Automatismes
-- =====================================================================

-- Numéros CLI / CMD / LOT par entreprise et par année.
create or replace function public.art_assign_ref() returns trigger language plpgsql set search_path = public as $$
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
revoke execute on function public.art_assign_ref() from public, anon, authenticated;
create trigger art_customers_ref before insert on public.art_customers for each row execute function public.art_assign_ref('CLI', 'first_contact_on');
create trigger art_orders_ref before insert on public.art_orders for each row execute function public.art_assign_ref('CMD', 'ordered_on');
create trigger art_batches_ref before insert on public.art_batches for each row execute function public.art_assign_ref('LOT', 'made_on');

-- Une ligne liée doit appartenir à la même entreprise.
create or replace function public.art_same_company() returns trigger language plpgsql set search_path = public as $$
declare j jsonb := to_jsonb(new); k text; v_ok boolean;
begin
  foreach k in array array['customer_id:art_customers','product_id:art_products','material_id:art_materials','batch_id:art_batches','order_id:art_orders','reservation_id:art_reservations'] loop
    if (j ->> split_part(k, ':', 1)) is not null then
      execute format('select exists (select 1 from public.%I where id = $1 and company_id = $2)', split_part(k, ':', 2))
        into v_ok using (j ->> split_part(k, ':', 1))::uuid, new.company_id;
      if not v_ok then raise exception 'Élément lié inconnu pour cette entreprise (%).', split_part(k, ':', 1); end if;
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public.art_same_company() from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['art_batches','art_recipe_lines','art_stock_moves','art_quality_tests','art_labels','art_orders','art_reservations','art_posts','art_ads'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.art_same_company()', t||'_company', t);
  end loop;
end $$;

-- Commandes : remplissage automatique (prix du catalogue, dates) et numéro de facture au paiement.
-- Reprend onEdit() du script : « Payé » → date d'encaissement ; « Expédiée » → date d'expédition.
create or replace function public.art_order_defaults() returns trigger language plpgsql set search_path = public as $$
declare v_n integer; v_year text;
begin
  if new.unit_price is null and new.product_id is not null then
    select price_ttc into new.unit_price from public.art_products where id = new.product_id;
  end if;
  if new.payment_status = 'Payé' and new.paid_on is null then new.paid_on := current_date; end if;
  if new.status in ('Expédiée','Remise en main propre') and new.shipped_on is null then new.shipped_on := current_date; end if;
  if new.payment_status = 'Annulée' then new.status := 'Annulée'; end if;
  if tg_op = 'UPDATE' and old.invoice_number is not null then
    -- Une facture émise ne change plus : ni numéro, ni montants.
    new.invoice_number := old.invoice_number;
    if new.unit_price is distinct from old.unit_price or new.quantity <> old.quantity or new.discount <> old.discount
       or new.shipping_billed <> old.shipping_billed or new.product_id is distinct from old.product_id then
      raise exception 'La facture % est émise : ses montants ne peuvent plus changer (faites un avoir).', old.invoice_number;
    end if;
  elsif new.payment_status = 'Payé' and new.invoice_number is null then
    v_year := to_char(coalesce(new.paid_on, current_date), 'YYYY');
    perform pg_advisory_xact_lock(hashtext('art_invoice' || new.company_id::text));
    select coalesce(max(nullif(split_part(invoice_number, '-', 3), '')::int), 0) + 1 into v_n
      from public.art_orders where company_id = new.company_id and invoice_number like 'FAC-' || v_year || '-%';
    new.invoice_number := 'FAC-' || v_year || '-' || lpad(v_n::text, 3, '0');
  end if;
  return new;
end $$;
revoke execute on function public.art_order_defaults() from public, anon, authenticated;
create trigger art_orders_defaults before insert or update on public.art_orders for each row execute function public.art_order_defaults();

create or replace function public.art_order_no_delete() returns trigger language plpgsql set search_path = public as $$
begin
  if old.invoice_number is not null then raise exception 'La facture % est émise : la commande ne peut pas être supprimée.', old.invoice_number; end if;
  return old;
end $$;
revoke execute on function public.art_order_no_delete() from public, anon, authenticated;
create trigger art_orders_no_delete before delete on public.art_orders for each row execute function public.art_order_no_delete();

-- Une précommande payée ou transformée suit sa commande.
create or replace function public.art_order_sync_reservation() returns trigger language plpgsql set search_path = public as $$
begin
  if new.reservation_id is not null then
    update public.art_reservations set order_id = new.id,
      status = case when new.payment_status = 'Payé' then 'Payée' when new.payment_status = 'Annulée' then 'Annulée' else 'Transformée en commande' end
    where id = new.reservation_id and company_id = new.company_id;
  end if;
  return null;
end $$;
revoke execute on function public.art_order_sync_reservation() from public, anon, authenticated;
create trigger art_orders_reservation after insert or update of payment_status, reservation_id on public.art_orders for each row execute function public.art_order_sync_reservation();

-- Fabrication : un lot passé « prêt à vendre » retire du stock ce que sa recette consomme (une seule fois).
-- Reprend deduireStock_() du script.
create or replace function public.art_batch_check() returns trigger language plpgsql set search_path = public as $$
begin
  if new.ready and new.stock_deducted_on is null
     and not exists (select 1 from public.art_recipe_lines where product_id = new.product_id and company_id = new.company_id) then
    raise exception 'Pas de recette pour ce produit : indiquez d''abord ce qu''un exemplaire consomme (Prix de revient).';
  end if;
  if tg_op = 'UPDATE' and old.stock_deducted_on is not null then
    if new.units <> old.units or new.product_id <> old.product_id then
      raise exception 'Le stock de ce lot a déjà été déduit : créez un nouveau lot ou un ajustement de stock.';
    end if;
    new.stock_deducted_on := old.stock_deducted_on;
    new.ready := true;
  end if;
  return new;
end $$;
revoke execute on function public.art_batch_check() from public, anon, authenticated;
create trigger art_batches_zcheck before insert or update on public.art_batches for each row execute function public.art_batch_check();

create or replace function public.art_batch_deduct() returns trigger language plpgsql set search_path = public as $$
begin
  if new.ready and new.stock_deducted_on is null then
    insert into public.art_stock_moves (company_id, moved_on, material_id, kind, quantity, reason, batch_id)
      select new.company_id, current_date, r.material_id, 'Sortie', round(sum(r.quantity) * new.units, 3),
             'Lot ' || new.ref || ' (' || new.units || ' exemplaire(s))', new.id
      from public.art_recipe_lines r where r.product_id = new.product_id and r.company_id = new.company_id
      group by r.material_id;
    update public.art_batches set stock_deducted_on = current_date where id = new.id;
  end if;
  return null;
end $$;
revoke execute on function public.art_batch_deduct() from public, anon, authenticated;
create trigger art_batches_deduct after insert or update of ready on public.art_batches for each row execute function public.art_batch_deduct();

-- À faire : « Fait » note la date.
create or replace function public.art_task_done() returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'Fait' and new.done_on is null then new.done_on := current_date; end if;
  if new.status <> 'Fait' then new.done_on := null; end if;
  return new;
end $$;
revoke execute on function public.art_task_done() from public, anon, authenticated;
create trigger art_tasks_done before insert or update on public.art_tasks for each row execute function public.art_task_done();

create or replace function public.art_touch_settings() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); new.public_slug := nullif(lower(trim(coalesce(new.public_slug, ''))), ''); return new; end $$;
revoke execute on function public.art_touch_settings() from public, anon, authenticated;
create trigger art_settings_touch before insert or update on public.art_settings for each row execute function public.art_touch_settings();

-- =====================================================================
-- Vues calculées (droits de l'utilisatrice : security_invoker)
-- =====================================================================

-- Stock et coût moyen de chaque matière.
create view public.art_material_stock with (security_invoker = true) as
select m.id, m.company_id, m.ref, m.name, m.category, m.supplier, m.unit, m.alert_threshold,
  coalesce(sum(case when s.kind in ('Entrée','Ajustement +') then s.quantity end), 0) as bought,
  coalesce(sum(case when s.kind in ('Sortie','Ajustement -') then s.quantity end), 0) as used,
  coalesce(sum(case when s.kind in ('Entrée','Ajustement +') then s.quantity else -s.quantity end), 0) as remaining,
  coalesce(sum(s.paid), 0) as paid_total,
  case when coalesce(sum(case when s.kind = 'Entrée' and s.paid is not null then s.quantity end), 0) > 0
       then round(sum(case when s.kind = 'Entrée' then s.paid end) / sum(case when s.kind = 'Entrée' and s.paid is not null then s.quantity end), 5) end as unit_cost,
  (m.alert_threshold is not null and coalesce(sum(case when s.kind in ('Entrée','Ajustement +') then s.quantity else -s.quantity end), 0) <= m.alert_threshold) as low
from public.art_materials m
left join public.art_stock_moves s on s.material_id = m.id
group by m.id;

-- Coût de revient, marge après prélèvements et stock de chaque produit.
create view public.art_product_overview with (security_invoker = true) as
with cost as (
  select r.product_id, round(sum(r.quantity * coalesce(ms.unit_cost, 0)), 2) as unit_cost,
         count(*) filter (where ms.unit_cost is null) as missing_prices
  from public.art_recipe_lines r join public.art_material_stock ms on ms.id = r.material_id
  group by r.product_id
), made as (
  select product_id, sum(units) as ready from public.art_batches where ready group by product_id
), sold as (
  select product_id, sum(quantity) as sold from public.art_orders where status <> 'Annulée' and payment_status <> 'Annulée' group by product_id
), booked as (
  select product_id, sum(quantity) as booked from public.art_reservations
  where kind = 'Précommande' and status in ('Nouvelle','Lien de paiement envoyé') group by product_id
)
select p.id, p.company_id, p.ref, p.slug, p.name, p.kind, p.price_ttc, p.launch_stock, p.on_sale, p.limited_edition,
  coalesce(c.unit_cost, 0) + p.tooling_share as unit_cost, coalesce(c.missing_prices, 0) as missing_prices,
  case when p.price_ttc is not null then round(p.price_ttc * (1 - public.art_total_rate(s)) - coalesce(c.unit_cost, 0) - p.tooling_share, 2) end as net_margin,
  case when coalesce(p.price_ttc, 0) > 0 then round((p.price_ttc * (1 - public.art_total_rate(s)) - coalesce(c.unit_cost, 0) - p.tooling_share) / p.price_ttc, 4) end as margin_rate,
  coalesce(m.ready, 0) as ready, coalesce(so.sold, 0) as sold, coalesce(b.booked, 0) as booked,
  coalesce(m.ready, 0) - coalesce(so.sold, 0) as available,
  greatest(p.launch_stock - coalesce(so.sold, 0) - coalesce(b.booked, 0), 0) as bookable,
  (coalesce(m.ready, 0) - coalesce(so.sold, 0)) <= coalesce(s.stock_alert, 1) as low
from public.art_products p
left join public.art_settings s on s.company_id = p.company_id
left join cost c on c.product_id = p.id
left join made m on m.product_id = p.id
left join sold so on so.product_id = p.id
left join booked b on b.product_id = p.id;

-- Clientes : nombre de commandes, CA payé, dernière commande.
create view public.art_customer_stats with (security_invoker = true) as
select c.id, c.company_id,
  count(o.id) filter (where o.status <> 'Annulée') as orders,
  coalesce(sum(o.total_ttc) filter (where o.payment_status = 'Payé'), 0) as paid_total,
  max(o.ordered_on) as last_order_on
from public.art_customers c left join public.art_orders o on o.customer_id = c.id
group by c.id;

-- Livre des recettes (registre obligatoire en micro) : se remplit tout seul depuis les commandes payées.
create view public.art_receipts_book with (security_invoker = true) as
select o.company_id, o.paid_on, o.invoice_number, o.ref as order_ref,
  trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')) as customer,
  'Vente ' || coalesce(p.name, 'de marchandises') || case when o.quantity > 1 then ' x' || o.quantity else '' end as nature,
  o.total_ttc, o.payment_method
from public.art_orders o
left join public.art_customers c on c.id = o.customer_id
left join public.art_products p on p.id = o.product_id
where o.payment_status = 'Payé' and o.paid_on is not null;

-- Mois par mois : CA encaissé, dépenses, prélèvements URSSAF, résultat.
create view public.art_monthly with (security_invoker = true) as
with months as (
  select company_id, date_trunc('month', paid_on)::date as month from public.art_orders where payment_status = 'Payé' and paid_on is not null
  union select company_id, date_trunc('month', spent_on)::date from public.art_expenses
  union select company_id, month from public.art_urssaf
)
select m.company_id, m.month,
  coalesce((select sum(total_ttc) from public.art_orders o where o.company_id = m.company_id and o.payment_status = 'Payé' and date_trunc('month', o.paid_on) = m.month), 0) as revenue,
  coalesce((select sum(quantity) from public.art_orders o where o.company_id = m.company_id and o.status <> 'Annulée' and date_trunc('month', o.ordered_on) = m.month), 0) as units,
  coalesce((select count(*) from public.art_orders o where o.company_id = m.company_id and o.status <> 'Annulée' and date_trunc('month', o.ordered_on) = m.month), 0) as orders,
  coalesce((select sum(amount_ttc) from public.art_expenses e where e.company_id = m.company_id and date_trunc('month', e.spent_on) = m.month), 0) as expenses,
  round(coalesce((select sum(total_ttc) from public.art_orders o where o.company_id = m.company_id and o.payment_status = 'Payé' and date_trunc('month', o.paid_on) = m.month), 0)
        * coalesce((select public.art_total_rate(s) from public.art_settings s where s.company_id = m.company_id), 0.1297), 2) as urssaf_due,
  u.declared_on, u.paid_on,
  (m.month + interval '2 months' - interval '1 day')::date as declare_before
from (select distinct company_id, month from months) m
left join public.art_urssaf u on u.company_id = m.company_id and u.month = m.month;

-- =====================================================================
-- Site / boutique : stock public, précommande, liste d'attente, demande de devis
-- (remplace doGet / doPost du script « Reservations »)
-- =====================================================================

create or replace function public.art_public_catalog(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', true, 'boutique', s.trade_name, 'produits', coalesce(jsonb_agg(jsonb_build_object(
      'cle', coalesce(nullif(v.slug, ''), lower(v.ref)), 'nom', v.name, 'type', v.kind, 'prix', v.price_ttc,
      'edition_limitee', v.limited_edition, 'stock', v.bookable, 'total', v.launch_stock) order by v.kind, v.name)
      filter (where v.id is not null), '[]'::jsonb))
  from public.art_settings s
  left join public.art_product_overview v on v.company_id = s.company_id and v.on_sale
  where s.public_slug = lower(p_slug) and s.public_enabled
  group by s.trade_name
$$;

create or replace function public.art_public_submit(p_slug text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_company uuid; v_email text; v_product public.art_products; v_qty integer; v_kind text;
  v_left integer; v_acc text[] := '{}'; v_key text; v_acc_product public.art_products; v_id uuid;
  c text := '[[:cntrl:]]';
begin
  select company_id into v_company from public.art_settings where public_slug = lower(p_slug) and public_enabled;
  if v_company is null then return jsonb_build_object('ok', false, 'raison', 'boutique'); end if;
  if coalesce(p ->> 'site_web', '') <> '' then return jsonb_build_object('ok', true); end if;  -- piège à robots
  v_email := lower(left(trim(coalesce(p ->> 'email', '')), 120));
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'raison', 'email'); end if;
  -- Pas plus de 20 envois par heure et par adresse e-mail (abus).
  if (select count(*) from public.art_reservations where company_id = v_company and email = v_email and created_at > now() - interval '1 hour')
     + (select count(*) from public.art_quote_requests where company_id = v_company and email = v_email and created_at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('ok', false, 'raison', 'trop');
  end if;

  if p ->> 'type' = 'devis' then
    insert into public.art_quote_requests (company_id, request, occasion, wished_on, pieces, idea, budget, first_name, email)
    values (v_company, left(regexp_replace(coalesce(p ->> 'demande', ''), c, '', 'g'), 20), left(regexp_replace(coalesce(p ->> 'occasion', ''), c, '', 'g'), 30),
      case when coalesce(p ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' then (p ->> 'date')::date end,
      greatest(1, least(500, coalesce(nullif(regexp_replace(coalesce(p ->> 'pieces', ''), '\D', '', 'g'), '')::int, 1))),
      left(coalesce(p ->> 'idee', ''), 1000), left(coalesce(p ->> 'budget', ''), 40), left(trim(coalesce(p ->> 'prenom', '')), 60), v_email)
    returning id into v_id;
    return jsonb_build_object('ok', true, 'type', 'devis', 'id', v_id);
  end if;

  perform pg_advisory_xact_lock(hashtext('art_public' || v_company::text));
  select * into v_product from public.art_products
    where company_id = v_company and on_sale and (slug = lower(coalesce(p ->> 'coffret', '')) or lower(ref) = lower(coalesce(p ->> 'coffret', '')));
  if v_product.id is null then return jsonb_build_object('ok', false, 'raison', 'coffret'); end if;
  v_kind := case when p ->> 'type' = 'attente' then 'Liste d''attente' else 'Précommande' end;
  v_qty := greatest(1, least(5, coalesce(nullif(regexp_replace(coalesce(p ->> 'quantite', ''), '\D', '', 'g'), '')::int, 1)));
  if v_kind = 'Précommande' then
    select bookable into v_left from public.art_product_overview where id = v_product.id;
    if coalesce(v_left, 0) < v_qty then return jsonb_build_object('ok', false, 'raison', 'stock', 'stock', public.art_public_catalog(p_slug) -> 'produits'); end if;
    if jsonb_typeof(p -> 'options') = 'array' then
      for v_key in select jsonb_array_elements_text(p -> 'options') loop
        select * into v_acc_product from public.art_products
          where company_id = v_company and on_sale and id <> v_product.id and (slug = lower(v_key) or lower(ref) = lower(v_key));
        if v_acc_product.id is not null and not (v_acc_product.name = any(v_acc)) then
          select bookable into v_left from public.art_product_overview where id = v_acc_product.id;
          if coalesce(v_left, 0) < 1 then return jsonb_build_object('ok', false, 'raison', 'stock', 'stock', public.art_public_catalog(p_slug) -> 'produits'); end if;
          v_acc := v_acc || v_acc_product.name;
          -- L'accessoire réserve aussi son stock (une précommande de 1, rattachée).
          insert into public.art_reservations (company_id, kind, product_id, quantity, first_name, email, source, note)
          values (v_company, 'Précommande', v_acc_product.id, 1, left(trim(coalesce(p ->> 'prenom', '')), 60), v_email, 'Site', 'Accessoire ajouté à ' || v_product.name);
        end if;
      end loop;
    end if;
  end if;
  insert into public.art_reservations (company_id, kind, product_id, quantity, first_name, last_name, email, phone, address, city, gift_for, message, accessories, source)
  values (v_company, v_kind, v_product.id, case when v_kind = 'Précommande' then v_qty end,
    left(trim(coalesce(p ->> 'prenom', '')), 60), left(trim(coalesce(p ->> 'nom', '')), 60), v_email,
    left(trim(coalesce(p ->> 'telephone', '')), 30), left(trim(coalesce(p ->> 'adresse', '')), 200), left(trim(coalesce(p ->> 'ville', '')), 100),
    left(trim(coalesce(p ->> 'pour', '')), 60), left(trim(coalesce(p ->> 'message', '')), 500), array_to_string(v_acc, ', '),
    case when p ->> 'source' = 'Formulaire' then 'Formulaire' else 'Site' end)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'type', v_kind, 'id', v_id, 'stock', public.art_public_catalog(p_slug) -> 'produits');
end $$;

revoke all on function public.art_public_catalog(text) from public;
revoke all on function public.art_public_submit(text, jsonb) from public;
grant execute on function public.art_public_catalog(text) to anon, authenticated, service_role;
grant execute on function public.art_public_submit(text, jsonb) to anon, authenticated, service_role;

-- =====================================================================
-- Sécurité
-- =====================================================================
do $$ declare t text; begin
  foreach t in array array['art_settings','art_milestones','art_customers','art_products','art_materials','art_batches','art_recipe_lines',
    'art_stock_moves','art_quality_tests','art_labels','art_orders','art_reservations','art_quote_requests','art_expenses','art_fixed_costs',
    'art_posts','art_followers','art_ads','art_tasks','art_urssaf'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_access_company(company_id, ''immo'')) with check (public.can_access_company(company_id, ''immo''))', t||'_tenant', t);
    if t not in ('art_settings','art_urssaf') then execute format('create index %I on public.%I (company_id)', t||'_company_idx', t); end if;
  end loop;
end $$;
do $$ declare v text; begin
  foreach v in array array['art_material_stock','art_product_overview','art_customer_stats','art_receipts_book','art_monthly'] loop
    execute format('revoke all on public.%I from anon', v);
    execute format('grant select on public.%I to authenticated, service_role', v);
  end loop;
end $$;
create index art_moves_material_idx on public.art_stock_moves (material_id);
create index art_recipe_product_idx on public.art_recipe_lines (product_id);
create index art_batches_product_idx on public.art_batches (product_id);
create index art_orders_product_idx on public.art_orders (product_id);
create index art_orders_customer_idx on public.art_orders (customer_id);
create index art_reservations_product_idx on public.art_reservations (product_id);
