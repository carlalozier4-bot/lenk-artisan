-- Prix d'achat des articles revendus tels quels (brûle-parfum, éteignoir…) : ajouté au coût de revient.
alter table public.art_products add column if not exists purchase_cost numeric(10,2) check (purchase_cost is null or purchase_cost >= 0);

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
  coalesce(c.unit_cost, 0) + (p.tooling_share + coalesce(p.purchase_cost, 0)) as unit_cost, coalesce(c.missing_prices, 0) as missing_prices,
  case when p.price_ttc is not null then round(p.price_ttc * (1 - public.art_total_rate(s)) - coalesce(c.unit_cost, 0) - (p.tooling_share + coalesce(p.purchase_cost, 0)), 2) end as net_margin,
  case when coalesce(p.price_ttc, 0) > 0 then round((p.price_ttc * (1 - public.art_total_rate(s)) - coalesce(c.unit_cost, 0) - (p.tooling_share + coalesce(p.purchase_cost, 0))) / p.price_ttc, 4) end as margin_rate,
  coalesce(m.ready, 0) as ready, coalesce(so.sold, 0) as sold, coalesce(b.booked, 0) as booked,
  coalesce(m.ready, 0) - coalesce(so.sold, 0) as available,
  greatest(p.launch_stock - coalesce(so.sold, 0) - coalesce(b.booked, 0), 0) as bookable,
  (coalesce(m.ready, 0) - coalesce(so.sold, 0)) <= coalesce(s.stock_alert, 1) as low,
  -- Onglet Prix de revient du classeur : exemplaires à vendre par mois pour l'objectif, marge si le port est offert.
  case when p.price_ttc is not null and coalesce(s.monthly_net_goal, 0) > 0
        and (p.price_ttc * (1 - public.art_total_rate(s)) - coalesce(c.unit_cost, 0) - (p.tooling_share + coalesce(p.purchase_cost, 0))) > 0
       then ceil(s.monthly_net_goal / (p.price_ttc * (1 - public.art_total_rate(s)) - coalesce(c.unit_cost, 0) - (p.tooling_share + coalesce(p.purchase_cost, 0))))::int end as units_for_goal,
  case when p.price_ttc is not null
       then round(p.price_ttc * (1 - public.art_total_rate(s)) - coalesce(c.unit_cost, 0) - (p.tooling_share + coalesce(p.purchase_cost, 0)) - coalesce(s.shipping_cost, 0), 2) end as margin_free_shipping
from public.art_products p
left join public.art_settings s on s.company_id = p.company_id
left join cost c on c.product_id = p.id
left join made m on m.product_id = p.id
left join sold so on so.product_id = p.id
left join booked b on b.product_id = p.id;
revoke all on public.art_product_overview from anon;
grant select on public.art_product_overview to authenticated, service_role;

-- Mouvements de stock reliés à la dépense (ticket ou facture d'achat) qui les a créés.
alter table public.art_stock_moves add column if not exists expense_id uuid references public.art_expenses(id) on delete set null;
create index if not exists art_stock_moves_expense_idx on public.art_stock_moves (expense_id);

-- Trésorerie : solde du compte bancaire de l'atelier au jour de la saisie (point de départ J0).
alter table public.art_settings
  add column if not exists bank_balance numeric(12,2),
  add column if not exists bank_balance_on date;

-- Fichiers Google Drive : image d'étiquette prête (pictogrammes) et fichier de la fiche de sécurité.
alter table public.art_sds
  add column if not exists label_image_url text not null default '',
  add column if not exists file_url text not null default '';
