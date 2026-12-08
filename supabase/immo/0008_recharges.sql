-- Réparations « récupérables sur le locataire » : refacturées sur l'appel de loyer, visibles sur la quittance.
alter table public.immo_rent_calls add column if not exists recharges numeric(10,2) not null default 0 check (recharges >= 0);
alter table public.immo_rent_calls drop column if exists amount_due;
alter table public.immo_rent_calls add column amount_due numeric(10,2) generated always as (rent_hc + charges + recharges) stored;
alter table public.immo_property_expenses add column if not exists billed_call_id uuid references public.immo_rent_calls(id) on delete set null;
grant select, insert, update, delete on public.immo_rent_calls, public.immo_property_expenses to authenticated;
grant all on public.immo_rent_calls, public.immo_property_expenses to service_role;
