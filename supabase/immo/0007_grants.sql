-- Droits manquants : le serveur (service_role) et les utilisateurs connectés (authenticated)
-- n'avaient pas accès aux tables immo_* → « permission denied ».
do $$
declare t text;
begin
  for t in select table_name from information_schema.tables
           where table_schema='public' and table_type='BASE TABLE' and table_name like 'immo\_%' loop
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

grant select, insert, update, delete on
  public.immo_properties, public.immo_leases, public.immo_rent_calls,
  public.immo_property_expenses, public.immo_owner_payouts,
  public.immo_applicants, public.immo_inspections
to authenticated;

grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
