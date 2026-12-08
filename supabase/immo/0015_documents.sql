-- Archives des documents de location : quittances, reçus, baux et baux signés.
create table if not exists public.immo_documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  lease_id uuid references public.immo_leases(id) on delete cascade,
  call_id uuid references public.immo_rent_calls(id) on delete set null,
  kind text not null check (kind in ('quittance','recu','bail_modele','bail_signe')),
  label text not null,
  period date,
  amount numeric(10,2),
  storage_path text not null,
  size_bytes integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists immo_documents_lease_idx on public.immo_documents(company_id, lease_id, created_at desc);
alter table public.immo_documents enable row level security;
drop policy if exists immo_documents_tenant on public.immo_documents;
create policy immo_documents_tenant on public.immo_documents for all to authenticated
  using (public.can_access_company(company_id, 'immo')) with check (public.can_access_company(company_id, 'immo'));
grant select, insert, update, delete on public.immo_documents to authenticated;
grant all on public.immo_documents to service_role;

-- Coffre privé : aucun accès direct depuis le navigateur, tout passe par le serveur (liens signés de 60 s).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('immo-docs', 'immo-docs', false, 8388608, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 8388608, allowed_mime_types = array['application/pdf'];
