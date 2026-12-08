-- Réglages de l'agence : jour du mois où les appels de loyer du mois suivant sont créés pour tous les baux.
create table if not exists public.immo_settings (
  company_id uuid primary key references public.companies(id) on delete cascade,
  rent_call_day integer not null default 26 check (rent_call_day between 1 and 28),
  updated_at timestamptz not null default now()
);
alter table public.immo_settings enable row level security;
drop policy if exists immo_settings_tenant on public.immo_settings;
create policy immo_settings_tenant on public.immo_settings for all to authenticated
  using (public.can_access_company(company_id, 'immo')) with check (public.can_access_company(company_id, 'immo'));
grant select, insert, update, delete on public.immo_settings to authenticated;
grant all on public.immo_settings to service_role;
