-- Zone suivie par l'agence pour le catalogue (codes postaux envoyés au fournisseur d'annonces).
create table if not exists public.catalog_settings (
  company_id uuid primary key references public.companies(id) on delete cascade,
  zipcodes text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.catalog_settings enable row level security;
revoke all on public.catalog_settings from anon;
grant select, insert, update on public.catalog_settings to authenticated;
grant all on public.catalog_settings to service_role;
drop policy if exists catalog_settings_agency on public.catalog_settings;
create policy catalog_settings_agency on public.catalog_settings for all to authenticated
  using (public.can_access_company(company_id, 'immo')) with check (public.can_access_company(company_id, 'immo'));
