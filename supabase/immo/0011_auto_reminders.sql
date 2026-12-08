-- Relances automatiques des loyers impayés (désactivables bail par bail).
alter table public.immo_leases add column if not exists auto_reminders boolean not null default true;
grant select, insert, update, delete on public.immo_leases to authenticated;
grant all on public.immo_leases to service_role;
