-- Socle LENK OS, migration 20261116082734 (0067_company_status_required), copiée depuis l'historique de la base BTP.
alter table public.companies
  add column if not exists tva_periodicity text check (tva_periodicity in ('mensuelle','trimestrielle','annuelle_simplifiee')),
  add column if not exists status_confirmed_at timestamptz;
;
