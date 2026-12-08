-- Espaces VIP locataire (quittances) et propriétaire (comptes rendus de gestion).
alter table public.immo_vip_links add column if not exists lease_id uuid references public.immo_leases(id) on delete cascade;
alter table public.immo_vip_links add column if not exists owner_name text;
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid='public.immo_vip_links'::regclass and contype='c'
             and (pg_get_constraintdef(oid) like '%acquereur%') loop
    execute format('alter table public.immo_vip_links drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.immo_vip_links add constraint immo_vip_links_kind_check
  check (kind in ('vendeur','bailleur','acquereur','locataire','proprietaire'));
alter table public.immo_vip_links add constraint immo_vip_links_target_check
  check (
    (kind = 'acquereur' and opportunity_id is not null)
    or (kind in ('vendeur','bailleur') and mandate_id is not null)
    or (kind = 'locataire' and lease_id is not null)
    or (kind = 'proprietaire' and owner_name is not null and length(trim(owner_name)) > 0)
  );
