-- Artisans 0002 : ce qui manquait par rapport au classeur « Petit théâtre de cire - Gestion (LENK OS) ».
-- 1. Bibliothèque des fiches de données de sécurité des parfums (au taux utilisé) et étiquettes CLP générées.
-- 2. Consignes d'utilisation (bougie NF EN 15494, fondant) et nom de l'artisane sur les étiquettes.
-- 3. Catalogue : exemplaires à vendre pour l'objectif et marge si le port est offert.

create table public.art_sds (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  code text not null,                                  -- ex. ROSE-DAMOUR-10
  scent text not null,                                 -- parfum
  rate text not null default '',                       -- taux dans la cire, ex. 10 %
  supplier text not null default '',
  material_id uuid references public.art_materials(id) on delete set null,
  pictograms text not null default '',                 -- ex. GHS07 GHS09 (vide ou « Aucun » = pas de pictogramme)
  signal_word text not null default '',                -- Attention / Danger / vide
  hazard_statements text not null default '',          -- mentions H
  precautionary_statements text not null default '',   -- conseils P
  euh208 text not null default '',                     -- allergènes sous le seuil de classement
  contains text not null default '',                   -- substances à nommer « Contient : »
  classification text not null default '',
  source_file text not null default '',                -- fiche fournisseur d'origine
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (company_id, code)
);

alter table public.art_labels
  add column piece text not null default '',            -- ex. « Fondant Zeste : gingembre »
  add column piece_kind text not null default 'Bougie' check (piece_kind in ('Bougie','Fondant','Autre')),
  add column sds_id uuid references public.art_sds(id) on delete set null,
  add column lot text not null default '',
  add column net_weight_g numeric(8,1) check (net_weight_g is null or net_weight_g > 0);
alter table public.art_labels alter column product_id drop not null;

alter table public.art_settings
  add column maker_name text not null default '',
  add column maker_address text not null default '',
  add column candle_instructions text not null default 'Ne jamais laisser une bougie allumée sans surveillance. Ne jamais allumer une bougie près d''objets qui peuvent prendre feu. Toujours garder une bougie hors de portée des enfants et des animaux. Poser sur un support résistant à la chaleur. Couper la mèche à 5 mm avant chaque allumage. Éteindre avec un éteignoir.',
  add column melt_instructions text not null default 'À utiliser dans un brûle-parfum prévu à cet effet. Ne jamais laisser un brûle-parfum allumé sans surveillance. Garder hors de portée des enfants et des animaux.';

-- Une étiquette ou une fiche liée doit appartenir à la même entreprise.
create or replace function public.art_label_same_company() returns trigger language plpgsql set search_path = public as $$
begin
  if new.sds_id is not null and not exists (select 1 from public.art_sds where id = new.sds_id and company_id = new.company_id) then
    raise exception 'Fiche de sécurité inconnue pour cette entreprise.';
  end if;
  return new;
end $$;
revoke execute on function public.art_label_same_company() from public, anon, authenticated;
create trigger art_labels_sds before insert or update on public.art_labels for each row execute function public.art_label_same_company();
create trigger art_sds_company before insert or update on public.art_sds for each row execute function public.art_same_company();

alter table public.art_sds enable row level security;
revoke all on public.art_sds from anon;
grant select, insert, update, delete on public.art_sds to authenticated;
grant all on public.art_sds to service_role;
create policy art_sds_tenant on public.art_sds for all to authenticated
  using (public.can_access_company(company_id, 'immo')) with check (public.can_access_company(company_id, 'immo'));
create index art_sds_company_idx on public.art_sds (company_id);

create or replace view public.art_product_overview with (security_invoker = true) as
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
  (coalesce(m.ready, 0) - coalesce(so.sold, 0)) <= coalesce(s.stock_alert, 1) as low,
  -- Onglet Prix de revient du classeur : exemplaires à vendre par mois pour l'objectif, marge si le port est offert.
  case when p.price_ttc is not null and coalesce(s.monthly_net_goal, 0) > 0
        and (p.price_ttc * (1 - public.art_total_rate(s)) - coalesce(c.unit_cost, 0) - p.tooling_share) > 0
       then ceil(s.monthly_net_goal / (p.price_ttc * (1 - public.art_total_rate(s)) - coalesce(c.unit_cost, 0) - p.tooling_share))::int end as units_for_goal,
  case when p.price_ttc is not null
       then round(p.price_ttc * (1 - public.art_total_rate(s)) - coalesce(c.unit_cost, 0) - p.tooling_share - coalesce(s.shipping_cost, 0), 2) end as margin_free_shipping
from public.art_products p
left join public.art_settings s on s.company_id = p.company_id
left join cost c on c.product_id = p.id
left join made m on m.product_id = p.id
left join sold so on so.product_id = p.id
left join booked b on b.product_id = p.id;
revoke all on public.art_product_overview from anon;
grant select on public.art_product_overview to authenticated, service_role;
