-- Socle LENK OS, migration 20261115195857 (0059_operating_invoices), copiée depuis l'historique de la base BTP.
create table public.operating_invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  category text not null default 'Autre',
  supplier text not null check (length(btrim(supplier)) > 0),
  number text not null default '',
  invoice_date date not null,
  amount_ht numeric(12,2) not null check (amount_ht >= 0),
  amount_ttc numeric(12,2) not null check (amount_ttc >= 0),
  storage_path text,
  file_name text not null default '',
  notes text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (storage_path is null or storage_path like company_id::text || '/%')
);
create index operating_invoices_company_date on public.operating_invoices (company_id, invoice_date desc);
alter table public.operating_invoices enable row level security;
create policy operating_invoices_access on public.operating_invoices for all to authenticated
  using (public.can_access_company(company_id, 'expenses')) with check (public.can_access_company(company_id, 'expenses'));
grant select, insert, update, delete on public.operating_invoices to authenticated, service_role;
;
