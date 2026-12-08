-- Activation de la facture électronique auprès de l'administration (inscription à l'annuaire via la plateforme agréée), faite depuis LENK OS.
alter table public.companies
  add column if not exists einvoice_dgfip_activated_at timestamptz,
  add column if not exists einvoice_sendable_from date,
  add column if not exists einvoice_enterprise_size text,
  add column if not exists einvoice_naf_code text,
  add column if not exists einvoice_type_operation text;
