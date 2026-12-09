-- Artisans 0003 : devis et factures libres (multi-lignes), numérotation de factures unique, paiement Stripe des commandes.

-- ---------- Numéro de facture unique (commandes + factures libres), continu par année ----------
create or replace function public.art_next_invoice_number(p_company uuid, p_day date) returns text
language plpgsql set search_path = public as $$
declare v_year text := to_char(coalesce(p_day, current_date), 'YYYY'); v_n integer;
begin
  perform pg_advisory_xact_lock(hashtext('art_invoice' || p_company::text));
  select coalesce(max(n), 0) + 1 into v_n from (
    select nullif(split_part(invoice_number, '-', 3), '')::int as n from public.art_orders
      where company_id = p_company and invoice_number like 'FAC-' || v_year || '-%'
    union all
    select nullif(split_part(ref, '-', 3), '')::int from public.art_documents
      where company_id = p_company and kind = 'Facture' and ref like 'FAC-' || v_year || '-%'
  ) x;
  return 'FAC-' || v_year || '-' || lpad(v_n::text, 3, '0');
end $$;
revoke execute on function public.art_next_invoice_number(uuid, date) from public, anon, authenticated;

-- ---------- Devis et factures libres ----------
create table public.art_documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null check (kind in ('Devis','Facture')),
  ref text not null default '',                        -- DEV-AAAA-NNN ; FAC-AAAA-NNN attribué à l'émission
  status text not null default 'Brouillon' check (status in ('Brouillon','Envoyé','Accepté','Refusé','Émise','Payée','Annulée')),
  customer_id uuid references public.art_customers(id) on delete restrict,
  quote_request_id uuid references public.art_quote_requests(id) on delete set null,
  source_document_id uuid references public.art_documents(id) on delete set null,  -- devis d'origine d'une facture
  issued_on date not null default current_date,
  valid_until date,
  lines jsonb not null default '[]'::jsonb check (jsonb_typeof(lines) = 'array'),
  discount numeric(10,2) not null default 0 check (discount >= 0),
  shipping numeric(10,2) not null default 0 check (shipping >= 0),
  total_ttc numeric(12,2) not null default 0,
  deposit_pct numeric(5,2) not null default 0 check (deposit_pct between 0 and 100),
  paid_on date,
  payment_method text not null default '',
  sent_on date,
  notes text not null default '',
  terms text not null default '',
  created_at timestamptz not null default now()
);
create unique index art_documents_ref_idx on public.art_documents (company_id, ref) where ref <> '';
create index art_documents_company_idx on public.art_documents (company_id);

-- Total recalculé à partir des lignes ; numéros ; une facture émise ne change plus.
create or replace function public.art_document_defaults() returns trigger language plpgsql set search_path = public as $$
declare v_sum numeric := 0; l jsonb; v_n integer;
begin
  for l in select * from jsonb_array_elements(new.lines) loop
    if coalesce(trim(l ->> 'label'), '') = '' then raise exception 'Chaque ligne doit avoir une désignation.'; end if;
    if coalesce((l ->> 'qty')::numeric, 0) <= 0 or coalesce((l ->> 'unit_price')::numeric, -1) < 0 then
      raise exception 'Quantité positive et prix unitaire positif ou nul sur chaque ligne.';
    end if;
    v_sum := v_sum + round((l ->> 'qty')::numeric * (l ->> 'unit_price')::numeric, 2);
  end loop;
  new.total_ttc := greatest(round(v_sum - new.discount + new.shipping, 2), 0);
  if new.kind = 'Devis' and new.status in ('Émise','Payée') then raise exception 'Un devis est Brouillon, Envoyé, Accepté, Refusé ou Annulé.'; end if;
  if new.kind = 'Facture' and new.status in ('Envoyé','Accepté','Refusé') then raise exception 'Une facture est Brouillon, Émise, Payée ou Annulée.'; end if;
  if new.status = 'Payée' and new.paid_on is null then new.paid_on := current_date; end if;

  if tg_op = 'UPDATE' and old.kind = 'Facture' and old.ref <> '' then
    if new.lines is distinct from old.lines or new.discount <> old.discount or new.shipping <> old.shipping
       or new.customer_id is distinct from old.customer_id or new.kind <> old.kind or new.issued_on <> old.issued_on then
      raise exception 'La facture % est émise : elle ne peut plus être modifiée (faites un avoir).', old.ref;
    end if;
    if new.status = 'Brouillon' then raise exception 'Une facture émise ne repasse pas en brouillon.'; end if;
    new.ref := old.ref;
  end if;

  if new.kind = 'Devis' and coalesce(new.ref, '') = '' then
    perform pg_advisory_xact_lock(hashtext('art_devis' || new.company_id::text));
    select coalesce(max(nullif(split_part(ref, '-', 3), '')::int), 0) + 1 into v_n from public.art_documents
      where company_id = new.company_id and kind = 'Devis' and ref like 'DEV-' || to_char(new.issued_on, 'YYYY') || '-%';
    new.ref := 'DEV-' || to_char(new.issued_on, 'YYYY') || '-' || lpad(v_n::text, 3, '0');
    if new.valid_until is null then new.valid_until := new.issued_on + 30; end if;
  end if;
  if new.kind = 'Facture' and coalesce(new.ref, '') = '' and new.status in ('Émise','Payée','Annulée') then
    if jsonb_array_length(new.lines) = 0 then raise exception 'Une facture sans ligne ne peut pas être émise.'; end if;
    if new.customer_id is null then raise exception 'Choisissez la cliente avant d''émettre la facture.'; end if;
    new.ref := public.art_next_invoice_number(new.company_id, new.issued_on);
  end if;
  return new;
end $$;
revoke execute on function public.art_document_defaults() from public, anon, authenticated;
create trigger art_documents_defaults before insert or update on public.art_documents for each row execute function public.art_document_defaults();

create or replace function public.art_document_no_delete() returns trigger language plpgsql set search_path = public as $$
begin
  if old.kind = 'Facture' and old.ref <> '' then raise exception 'La facture % est émise : elle ne peut pas être supprimée.', old.ref; end if;
  return old;
end $$;
revoke execute on function public.art_document_no_delete() from public, anon, authenticated;
create trigger art_documents_no_delete before delete on public.art_documents for each row execute function public.art_document_no_delete();

-- Lien avec la demande de devis : devis envoyé / accepté / refusé met à jour la demande.
create or replace function public.art_document_sync_request() returns trigger language plpgsql set search_path = public as $$
begin
  if new.quote_request_id is not null and new.kind = 'Devis' then
    update public.art_quote_requests set
      status = case new.status when 'Envoyé' then 'Devis envoyé' when 'Accepté' then 'Acceptée' when 'Refusé' then 'Refusée' else status end,
      quote_amount = new.total_ttc
    where id = new.quote_request_id and company_id = new.company_id;
  end if;
  return null;
end $$;
revoke execute on function public.art_document_sync_request() from public, anon, authenticated;
create trigger art_documents_request after insert or update of status, lines, discount, shipping on public.art_documents for each row execute function public.art_document_sync_request();

create or replace function public.art_document_same_company() returns trigger language plpgsql set search_path = public as $$
begin
  if new.customer_id is not null and not exists (select 1 from public.art_customers where id = new.customer_id and company_id = new.company_id) then
    raise exception 'Cliente inconnue pour cette entreprise.'; end if;
  if new.quote_request_id is not null and not exists (select 1 from public.art_quote_requests where id = new.quote_request_id and company_id = new.company_id) then
    raise exception 'Demande de devis inconnue pour cette entreprise.'; end if;
  if new.source_document_id is not null and not exists (select 1 from public.art_documents where id = new.source_document_id and company_id = new.company_id) then
    raise exception 'Devis d''origine inconnu pour cette entreprise.'; end if;
  return new;
end $$;
revoke execute on function public.art_document_same_company() from public, anon, authenticated;
create trigger art_documents_company before insert or update on public.art_documents for each row execute function public.art_document_same_company();

alter table public.art_documents enable row level security;
revoke all on public.art_documents from anon;
grant select, insert, update, delete on public.art_documents to authenticated;
grant all on public.art_documents to service_role;
create policy art_documents_tenant on public.art_documents for all to authenticated
  using (public.can_access_company(company_id, 'immo')) with check (public.can_access_company(company_id, 'immo'));

-- Les commandes prennent leur numéro de facture dans la même suite que les factures libres.
create or replace function public.art_order_defaults() returns trigger language plpgsql set search_path = public as $$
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
       or new.shipping_billed <> old.shipping_billed or new.product_id is distinct from old.product_id then
      raise exception 'La facture % est émise : ses montants ne peuvent plus changer (faites un avoir).', old.invoice_number;
    end if;
  elsif new.payment_status = 'Payé' and new.invoice_number is null then
    new.invoice_number := public.art_next_invoice_number(new.company_id, coalesce(new.paid_on, current_date));
  end if;
  return new;
end $$;

-- ---------- Paiement par carte (Stripe Connect Standard : l'artisane est le commerçant) ----------
alter table public.art_settings
  add column stripe_account_id text,
  add column stripe_charges_enabled boolean not null default false,
  add column stripe_pay_after_preorder boolean not null default true;
alter table public.art_orders add column stripe_session_id text;
alter table public.art_reservations add column stripe_session_id text;

-- ---------- Livre des recettes et mois par mois : commandes payées + factures libres payées ----------
create or replace view public.art_receipts_book with (security_invoker = true) as
select o.company_id, o.paid_on, o.invoice_number, o.ref as order_ref,
  trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')) as customer,
  'Vente ' || coalesce(p.name, 'de marchandises') || case when o.quantity > 1 then ' x' || o.quantity else '' end as nature,
  o.total_ttc, o.payment_method
from public.art_orders o
left join public.art_customers c on c.id = o.customer_id
left join public.art_products p on p.id = o.product_id
where o.payment_status = 'Payé' and o.paid_on is not null
union all
select d.company_id, d.paid_on, d.ref, d.ref,
  trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')),
  coalesce(nullif(d.lines -> 0 ->> 'label', ''), 'Vente') || case when jsonb_array_length(d.lines) > 1 then ' (+' || (jsonb_array_length(d.lines) - 1) || ' ligne(s))' else '' end,
  d.total_ttc, d.payment_method
from public.art_documents d
left join public.art_customers c on c.id = d.customer_id
where d.kind = 'Facture' and d.status = 'Payée' and d.paid_on is not null;

create or replace view public.art_monthly with (security_invoker = true) as
with months as (
  select company_id, date_trunc('month', paid_on)::date as month from public.art_orders where payment_status = 'Payé' and paid_on is not null
  union select company_id, date_trunc('month', paid_on)::date from public.art_documents where kind = 'Facture' and status = 'Payée' and paid_on is not null
  union select company_id, date_trunc('month', spent_on)::date from public.art_expenses
  union select company_id, month from public.art_urssaf
), rev as (
  select company_id, date_trunc('month', paid_on)::date as month, sum(total_ttc) as revenue from (
    select company_id, paid_on, total_ttc from public.art_orders where payment_status = 'Payé' and paid_on is not null
    union all select company_id, paid_on, total_ttc from public.art_documents where kind = 'Facture' and status = 'Payée' and paid_on is not null
  ) x group by 1, 2
)
select m.company_id, m.month,
  coalesce(r.revenue, 0) as revenue,
  coalesce((select sum(quantity) from public.art_orders o where o.company_id = m.company_id and o.status <> 'Annulée' and date_trunc('month', o.ordered_on) = m.month), 0) as units,
  coalesce((select count(*) from public.art_orders o where o.company_id = m.company_id and o.status <> 'Annulée' and date_trunc('month', o.ordered_on) = m.month), 0)
    + coalesce((select count(*) from public.art_documents d where d.company_id = m.company_id and d.kind = 'Facture' and d.status in ('Émise','Payée') and date_trunc('month', d.issued_on) = m.month), 0) as orders,
  coalesce((select sum(amount_ttc) from public.art_expenses e where e.company_id = m.company_id and date_trunc('month', e.spent_on) = m.month), 0) as expenses,
  round(coalesce(r.revenue, 0) * coalesce((select public.art_total_rate(s) from public.art_settings s where s.company_id = m.company_id), 0.1297), 2) as urssaf_due,
  u.declared_on, u.paid_on,
  (m.month + interval '2 months' - interval '1 day')::date as declare_before
from (select distinct company_id, month from months) m
left join rev r on r.company_id = m.company_id and r.month = m.month
left join public.art_urssaf u on u.company_id = m.company_id and u.month = m.month;

grant select on public.art_receipts_book, public.art_monthly to authenticated, service_role;
revoke all on public.art_receipts_book, public.art_monthly from anon;
