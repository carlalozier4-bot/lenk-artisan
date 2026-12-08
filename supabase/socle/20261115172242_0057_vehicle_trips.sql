-- Socle LENK OS, migration 20261115172242 (0057_vehicle_trips), copiée depuis l'historique de la base BTP.

create table if not exists public.vehicle_trips (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  vehicle_id uuid not null references public.vehicles(id) on delete restrict,
  trip_date date not null,
  driver text not null default '' check (length(driver)<=120),
  project_id uuid references public.projects(id),
  from_place text not null default '' check (length(from_place)<=160),
  to_place text not null default '' check (length(to_place)<=160),
  km numeric(9,1) not null check (km>0 and km<=5000),
  purpose text not null default '' check (length(purpose)<=300),
  created_at timestamptz not null default now()
);
create index if not exists vehicle_trips_company_date on public.vehicle_trips(company_id, trip_date desc);
create index if not exists vehicle_trips_vehicle on public.vehicle_trips(vehicle_id);
alter table public.vehicle_trips enable row level security;
create policy vehicle_trips_access on public.vehicle_trips for all to authenticated
  using (public.can_access_company(company_id,'expenses')) with check (public.can_access_company(company_id,'expenses'));
grant select, insert, update, delete on public.vehicle_trips to authenticated, service_role;
create or replace function public.check_vehicle_trip() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if not exists(select 1 from public.vehicles v where v.id=new.vehicle_id and v.company_id=new.company_id) then raise exception 'Véhicule étranger à cette entreprise'; end if;
  if new.project_id is not null and not exists(select 1 from public.projects p where p.id=new.project_id and p.company_id=new.company_id) then raise exception 'Chantier étranger à cette entreprise'; end if;
  if new.trip_date > current_date + 1 then raise exception 'Un trajet ne peut pas être daté dans le futur'; end if;
  return new;
end $$;
drop trigger if exists vehicle_trips_check on public.vehicle_trips;
create trigger vehicle_trips_check before insert or update on public.vehicle_trips for each row execute function public.check_vehicle_trip();

;
