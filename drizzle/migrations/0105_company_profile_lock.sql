-- Verrouillage des informations de l'entreprise : une fois validées définitivement par le dirigeant (bouton « Valider définitivement »),
-- identité légale, assurances, fiscalité, facturation et statut du dirigeant ne sont plus modifiables depuis l'application.
-- Seul le support (service_role : espace gestion /admin) peut déverrouiller, sur présentation d'un justificatif.
alter table public.companies
  add column if not exists profile_locked_at timestamptz,
  add column if not exists profile_locked_by uuid;

create or replace function public.companies_profile_lock() returns trigger
language plpgsql set search_path to 'public' as $$
declare
  c text;
  protected text[] := array[
    'logo_data','name','siret','tva_number','address','phone','email','iban','bic','bank_name','rcs','legal_form','trades','trade_keys',
    'decennale_insurer','decennale_policy','rc_pro_policy','qualibat_number','insurance_zone',
    'tax_regime','tva_regime','tva_regime_since','tva_periodicity','urssaf_rate','safety_cushion','acre','liberatory_tax','liberatory_rate',
    'cfe_provision_rate','bank_balance','tva_rate','material_markup','retention_rate','payment_delay_days','recovery_indemnity','deposit_rate',
    'franchise_mention','reverse_charge_mention','dirigeant_status','dirigeant_pay','micro_activity','micro_services_share'];
  client boolean := coalesce(auth.role(), '') in ('authenticated', 'anon');
begin
  if tg_op = 'INSERT' then
    if client then new.profile_locked_at := null; new.profile_locked_by := null; end if;
    return new;
  end if;
  if not client then return new; end if; -- support (service_role) et maintenance : aucune restriction
  if new.profile_locked_at is distinct from old.profile_locked_at or new.profile_locked_by is distinct from old.profile_locked_by then
    raise exception 'Le verrouillage des informations ne se change que par le support.' using errcode = '42501';
  end if;
  if old.profile_locked_at is not null then
    foreach c in array protected loop
      if (to_jsonb(new) -> c) is distinct from (to_jsonb(old) -> c) then
        raise exception 'Informations verrouillées : pour toute modification, contactez le support et fournissez un justificatif.' using errcode = '42501';
      end if;
    end loop;
  end if;
  return new;
end $$;

drop trigger if exists companies_profile_lock on public.companies;
create trigger companies_profile_lock before insert or update on public.companies for each row execute function public.companies_profile_lock();
