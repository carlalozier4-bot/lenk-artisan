-- Avoirs (annulation ou remboursement partiel d'une facture émise) et relances automatiques.
alter table public.art_documents drop constraint if exists art_documents_kind_check;
alter table public.art_documents add constraint art_documents_kind_check check (kind in ('Devis','Facture','Avoir'));
alter table public.art_documents
  add column if not exists source_order_id uuid references public.art_orders(id) on delete restrict,  -- facture d'une commande
  add column if not exists reason text not null default '',                                         -- motif de l'avoir
  add column if not exists reminder_count integer not null default 0,
  add column if not exists last_reminder_on date;
alter table public.art_settings
  add column if not exists auto_reminders boolean not null default true,
  add column if not exists quote_reminder_days integer not null default 7 check (quote_reminder_days between 2 and 60),
  add column if not exists invoice_reminder_days integer not null default 15 check (invoice_reminder_days between 2 and 90);

-- Se déclenche après art_documents_defaults (ordre alphabétique) : le total est déjà calculé.
create or replace function public.art_document_credit() returns trigger language plpgsql set search_path = public as $$
declare v_src_total numeric; v_src_customer uuid; v_src_ref text; v_used numeric; v_n integer;
begin
  if new.kind <> 'Avoir' then return new; end if;
  if new.status not in ('Brouillon','Émise','Payée','Annulée') then raise exception 'Un avoir est Brouillon, Émis, Remboursé (Payée) ou Annulé.'; end if;
  if (new.source_document_id is null) = (new.source_order_id is null) then raise exception 'Un avoir se rattache à une seule facture.'; end if;
  if new.source_document_id is not null then
    select total_ttc, customer_id, ref into v_src_total, v_src_customer, v_src_ref from public.art_documents
      where id = new.source_document_id and company_id = new.company_id and kind = 'Facture' and ref <> '';
  else
    select total_ttc, customer_id, invoice_number into v_src_total, v_src_customer, v_src_ref from public.art_orders
      where id = new.source_order_id and company_id = new.company_id and coalesce(invoice_number, '') <> '';
  end if;
  if v_src_ref is null then raise exception 'L''avoir doit porter sur une facture émise de cette entreprise.'; end if;
  new.customer_id := coalesce(new.customer_id, v_src_customer);
  select coalesce(sum(total_ttc), 0) into v_used from public.art_documents
    where kind = 'Avoir' and status <> 'Annulée' and id <> new.id
      and (source_document_id = new.source_document_id or source_order_id = new.source_order_id);
  if new.status <> 'Annulée' and new.total_ttc + v_used > v_src_total then
    raise exception 'L''avoir dépasse ce qui reste à rembourser sur la facture % (% € au plus).', v_src_ref, v_src_total - v_used;
  end if;
  if new.notes = '' then new.notes := 'Avoir sur la facture ' || v_src_ref; end if;

  if tg_op = 'UPDATE' and old.kind = 'Avoir' and old.ref <> '' then
    if new.lines is distinct from old.lines or new.discount <> old.discount or new.shipping <> old.shipping or new.kind <> old.kind
       or new.issued_on <> old.issued_on or new.source_document_id is distinct from old.source_document_id
       or new.source_order_id is distinct from old.source_order_id then
      raise exception 'L''avoir % est émis : il ne peut plus être modifié.', old.ref;
    end if;
    if new.status = 'Brouillon' then raise exception 'Un avoir émis ne repasse pas en brouillon.'; end if;
    new.ref := old.ref;
  end if;
  if coalesce(new.ref, '') = '' and new.status in ('Émise','Payée','Annulée') then
    perform pg_advisory_xact_lock(hashtext('art_avoir' || new.company_id::text));
    select coalesce(max(nullif(split_part(ref, '-', 3), '')::int), 0) + 1 into v_n from public.art_documents
      where company_id = new.company_id and kind = 'Avoir' and ref like 'AV-' || to_char(new.issued_on, 'YYYY') || '-%';
    new.ref := 'AV-' || to_char(new.issued_on, 'YYYY') || '-' || lpad(v_n::text, 3, '0');
  end if;
  return new;
end $$;
revoke execute on function public.art_document_credit() from public, anon, authenticated;
drop trigger if exists art_documents_zcredit on public.art_documents;
create trigger art_documents_zcredit before insert or update on public.art_documents for each row execute function public.art_document_credit();

create or replace function public.art_document_no_delete() returns trigger language plpgsql set search_path = public as $$
begin
  if old.kind in ('Facture','Avoir') and old.ref <> '' then raise exception 'Le document % est émis : il ne peut pas être supprimé.', old.ref; end if;
  return old;
end $$;

-- Livre des recettes et mois par mois : un avoir remboursé vient en moins.
drop view if exists public.art_receipts_book;
create view public.art_receipts_book with (security_invoker = true) as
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
  case when d.kind = 'Avoir' then 'Avoir · ' || coalesce(nullif(d.reason, ''), d.notes)
       else coalesce(nullif(d.lines -> 0 ->> 'label', ''), 'Vente') || case when jsonb_array_length(d.lines) > 1 then ' (+' || (jsonb_array_length(d.lines) - 1) || ' ligne(s))' else '' end end,
  case when d.kind = 'Avoir' then -d.total_ttc else d.total_ttc end, d.payment_method
from public.art_documents d
left join public.art_customers c on c.id = d.customer_id
where d.kind in ('Facture','Avoir') and d.status = 'Payée' and d.paid_on is not null;

create or replace view public.art_monthly with (security_invoker = true) as
with months as (
  select company_id, date_trunc('month', paid_on)::date as month from public.art_orders where payment_status = 'Payé' and paid_on is not null
  union select company_id, date_trunc('month', paid_on)::date from public.art_documents where kind in ('Facture','Avoir') and status = 'Payée' and paid_on is not null
  union select company_id, date_trunc('month', spent_on)::date from public.art_expenses
  union select company_id, month from public.art_urssaf
), rev as (
  select company_id, date_trunc('month', paid_on)::date as month, sum(total_ttc) as revenue from (
    select company_id, paid_on, total_ttc from public.art_orders where payment_status = 'Payé' and paid_on is not null
    union all select company_id, paid_on, case when kind = 'Avoir' then -total_ttc else total_ttc end from public.art_documents
      where kind in ('Facture','Avoir') and status = 'Payée' and paid_on is not null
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
