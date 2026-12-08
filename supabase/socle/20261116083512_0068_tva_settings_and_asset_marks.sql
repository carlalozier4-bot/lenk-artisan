-- Socle LENK OS, migration 20261116083512 (0068_tva_settings_and_asset_marks), copiée depuis l'historique de la base BTP.
alter table public.companies add column if not exists tva_due_day integer check (tva_due_day between 1 and 31);
create table if not exists public.tva_asset_marks (
  company_id uuid not null references public.companies(id) on delete cascade,
  src text not null check (src in ('exp','op')),
  source_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (company_id, src, source_id)
);
alter table public.tva_asset_marks enable row level security;
revoke all on public.tva_asset_marks from anon, authenticated;
grant all on public.tva_asset_marks to service_role;
;
