-- Socle LENK OS, migration 20261114202215 (site_photos), copiée depuis l'historique de la base BTP.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-photos', 'site-photos', false, 3145728, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 3145728, allowed_mime_types = array['image/jpeg'];

create table public.site_photos (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete set null,
  user_id uuid not null,
  storage_path text not null unique,
  sha256 text not null,
  capture_nonce text not null unique,
  taken_at timestamptz not null default now(),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  accuracy_m double precision check (accuracy_m >= 0),
  note text not null default '' check (length(note) <= 300),
  source text not null default 'camera' check (source = 'camera')
);
create index site_photos_company_project on public.site_photos(company_id, project_id, taken_at desc);
create index site_photos_user on public.site_photos(user_id, taken_at desc);
alter table public.site_photos enable row level security;
revoke all on public.site_photos from anon, authenticated;
grant select, insert on public.site_photos to service_role;

create or replace function public.site_photos_immutable() returns trigger language plpgsql as $$
begin
  raise exception 'Une photo de chantier ne peut ni être modifiée ni supprimée.';
end $$;
create trigger site_photos_no_update before update on public.site_photos for each row execute function public.site_photos_immutable();
create trigger site_photos_no_delete before delete on public.site_photos for each row
  when (pg_trigger_depth() = 0) execute function public.site_photos_immutable();
;
