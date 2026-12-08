-- Statut du collaborateur (salarié ou indépendant/microentreprise) et véhicule personnel (indemnités km).
alter table public.employees add column if not exists worker_status text not null default 'salarie';
alter table public.employees drop constraint if exists employees_worker_status_check;
alter table public.employees add constraint employees_worker_status_check check (worker_status in ('salarie','independant'));
alter table public.employees add column if not exists own_vehicle boolean not null default false;
alter table public.employees add column if not exists vehicle_cv integer check (vehicle_cv is null or vehicle_cv between 1 and 20);
alter table public.employees add column if not exists vehicle_electric boolean not null default false;
alter table public.employees add column if not exists micro_siret text not null default '';
