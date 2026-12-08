alter table public.immo_owner_payouts add column if not exists comment text not null default '';
grant select, insert, update, delete on public.immo_owner_payouts to authenticated;
grant all on public.immo_owner_payouts to service_role;
