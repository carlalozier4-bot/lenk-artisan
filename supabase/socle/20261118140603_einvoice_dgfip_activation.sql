-- Socle LENK OS, migration 20261118140603 (einvoice_dgfip_activation), copiée depuis l'historique de la base BTP.
alter table public.companies
  add column if not exists einvoice_dgfip_activated_at timestamptz,
  add column if not exists einvoice_sendable_from date,
  add column if not exists einvoice_enterprise_size text,
  add column if not exists einvoice_naf_code text,
  add column if not exists einvoice_type_operation text;

-- Compte de test déjà activé à la main chez la plateforme : on le marque comme activé.
update public.companies set einvoice_dgfip_activated_at = now(), einvoice_sendable_from = current_date where id = '754e2de8-78cf-4a2f-8f49-53f085800bc7';
;
