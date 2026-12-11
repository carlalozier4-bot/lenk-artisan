-- Artisans 0012 : une commande peut contenir plusieurs lignes (coffret + accessoires, plus tard un panier).
-- 1 paiement = 1 commande = 1 facture. Lignes en plus du produit principal :
--   lines = [{ "product_id": uuid|null, "label": text, "quantity": int, "unit_price": numeric }, …]
-- Le total, le stock vendu, le livre des recettes et la facture tiennent compte de ces lignes.

alter table public.art_orders
  add column if not exists lines jsonb not null default '[]'::jsonb;
alter table public.art_orders drop constraint if exists art_orders_lines_array;
alter table public.art_orders add constraint art_orders_lines_array check (jsonb_typeof(lines) = 'array');

-- Somme des lignes (quantité × prix unitaire), tolérante aux champs manquants.
create or replace function public.art_lines_total(p_lines jsonb) returns numeric
language sql immutable parallel safe set search_path = public as $$
  select coalesce(sum(
           greatest(coalesce(nullif(e ->> 'quantity', '')::numeric, 1), 0)
         * greatest(coalesce(nullif(e ->> 'unit_price', '')::numeric, 0), 0)), 0)
  from jsonb_array_elements(case when jsonb_typeof(p_lines) = 'array' then p_lines else '[]'::jsonb end) e
$$;

-- Total TTC = produit principal − remise + port + lignes (PostgreSQL 17 : les vues qui en dépendent restent).
alter table public.art_orders alter column total_ttc set expression as (
  greatest(coalesce(unit_price, 0) * quantity - discount + shipping_billed + public.art_lines_total(lines), 0)
);

-- Une facture émise ne change plus : les lignes sont figées comme le reste.
create or replace function public.art_order_defaults() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.unit_price is null and new.product_id is not null then
    select price_ttc into new.unit_price from public.art_products where id = new.product_id;
  end if;
  if new.payment_status = 'Payé' and new.paid_on is null then new.paid_on := current_date; end if;
  if new.status in ('Expédiée','Remise en main propre') and new.shipped_on is null then new.shipped_on := current_date; end if;
  if new.payment_status = 'Annulée' then new.status := 'Annulée'; end if;
  if tg_op = 'UPDATE' and old.invoice_number is not null then
    new.invoice_number := old.invoice_number;
    if new.unit_price is distinct from old.unit_price or new.quantity <> old.quantity or new.discount <> old.discount
       or new.shipping_billed <> old.shipping_billed or new.product_id is distinct from old.product_id
       or new.lines is distinct from old.lines then
      raise exception 'La facture % est émise : ses montants ne peuvent plus changer (faites un avoir).', old.invoice_number;
    end if;
  elsif new.payment_status = 'Payé' and new.invoice_number is null then
    new.invoice_number := public.art_next_invoice_number(new.company_id, coalesce(new.paid_on, current_date));
  end if;
  return new;
end $$;
revoke execute on function public.art_order_defaults() from public, anon, authenticated;

-- Stock vendu : produit principal + lignes rattachées à un produit.
create or replace view public.art_product_overview with (security_invoker = true) as
with cost as (
  select r.product_id, round(sum(r.quantity * coalesce(ms.unit_cost, 0)), 2) as unit_cost,
         count(*) filter (where ms.unit_cost is null) as missing_prices
  from public.art_recipe_lines r join public.art_material_stock ms on ms.id = r.material_id
  group by r.product_id
), made as (
  select product_id, sum(units) as ready from public.art_batches where ready group by product_id
), sold as (
  select product_id, sum(q) as sold from (
    select product_id, quantity::numeric as q from public.art_orders
      where status <> 'Annulée' and payment_status <> 'Annulée'
    union all
    select nullif(e ->> 'product_id', '')::uuid, greatest(coalesce(nullif(e ->> 'quantity', '')::numeric, 1), 0)
      from public.art_orders o, jsonb_array_elements(o.lines) e
      where o.status <> 'Annulée' and o.payment_status <> 'Annulée' and coalesce(e ->> 'product_id', '') <> ''
  ) x group by product_id
), booked as (
  select product_id, sum(quantity) as booked from public.art_reservations
  where kind = 'Précommande' and status in ('Nouvelle','Lien de paiement envoyé') group by product_id
)
select p.id, p.company_id, p.ref, p.slug, p.name, p.kind, p.price_ttc, p.launch_stock, p.on_sale, p.limited_edition,
  coalesce(c.unit_cost, 0) + (p.tooling_share + coalesce(p.purchase_cost, 0)) as unit_cost, coalesce(c.missing_prices, 0) as missing_prices,
  case when p.price_ttc is not null then round(p.price_ttc * (1 - public.art_total_rate(s)) - coalesce(c.unit_cost, 0) - (p.tooling_share + coalesce(p.purchase_cost, 0)), 2) end as net_margin,
  case when coalesce(p.price_ttc, 0) > 0 then round((p.price_ttc * (1 - public.art_total_rate(s)) - coalesce(c.unit_cost, 0) - (p.tooling_share + coalesce(p.purchase_cost, 0))) / p.price_ttc, 4) end as margin_rate,
  coalesce(m.ready, 0) as ready, coalesce(so.sold, 0)::bigint as sold, coalesce(b.booked, 0) as booked,
  coalesce(m.ready, 0) - coalesce(so.sold, 0)::bigint as available,
  greatest(p.launch_stock - coalesce(so.sold, 0)::bigint - coalesce(b.booked, 0), 0) as bookable,
  (coalesce(m.ready, 0) - coalesce(so.sold, 0)::bigint) <= coalesce(s.stock_alert, 1) as low,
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

-- Livre des recettes : la nature mentionne les lignes en plus.
create or replace view public.art_receipts_book with (security_invoker = true) as
select o.company_id, o.paid_on, o.invoice_number, o.ref as order_ref,
  trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')) as customer,
  'Vente ' || coalesce(p.name, 'de marchandises') || case when o.quantity > 1 then ' x' || o.quantity else '' end
    || case when jsonb_array_length(o.lines) > 0 then ' (+' || jsonb_array_length(o.lines) || ' article(s))' else '' end as nature,
  o.total_ttc, o.payment_method
from public.art_orders o
left join public.art_customers c on c.id = o.customer_id
left join public.art_products p on p.id = o.product_id
where o.payment_status = 'Payé' and o.paid_on is not null
union all
select d.company_id, d.paid_on, d.ref, d.ref,
  trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')),
  case when d.kind = 'Avoir' then 'Avoir · ' || coalesce(nullif(d.reason, ''), d.notes)
       else coalesce(nullif(d.lines -> 0 ->> 'label', ''), 'Vente') || case when jsonb_array_length(d.lines) > 1 then ' (+' || (jsonb_array_length(d.lines) - 1) || ' ligne(s))' else '' end end,
  case when d.kind = 'Avoir' then -d.total_ttc else d.total_ttc end, d.payment_method
from public.art_documents d
left join public.art_customers c on c.id = d.customer_id
where d.kind in ('Facture','Avoir') and d.status = 'Payée' and d.paid_on is not null;
revoke all on public.art_receipts_book from anon;
grant select on public.art_receipts_book to authenticated, service_role;
