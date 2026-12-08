-- Verrouillage de l'identité d'expédition (nom, adresse souhaitée, adresse de réponse) : même principe que le profil entreprise.
-- Le dirigeant verrouille depuis l'application ; seul le support (service_role, espace gestion) peut déverrouiller sur justificatif.
alter table public.companies
  add column if not exists sender_locked_at timestamptz,
  add column if not exists sender_locked_by uuid;

create or replace function public.companies_sender_lock() returns trigger
language plpgsql set search_path to 'public' as $$
declare client boolean := coalesce(auth.role(), '') in ('authenticated', 'anon');
begin
  if tg_op = 'INSERT' then
    if client then new.sender_locked_at := null; new.sender_locked_by := null; end if;
    return new;
  end if;
  if not client then return new; end if;
  if new.sender_locked_at is distinct from old.sender_locked_at or new.sender_locked_by is distinct from old.sender_locked_by then
    raise exception 'Le verrouillage de l''identité d''expédition ne se change que par le support.' using errcode = '42501';
  end if;
  if old.sender_locked_at is not null and (
       new.sender_name is distinct from old.sender_name
    or new.sender_email_requested is distinct from old.sender_email_requested
    or new.reply_to_email is distinct from old.reply_to_email) then
    raise exception 'Identité d''expédition verrouillée : pour toute modification, contactez le support et fournissez un justificatif.' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists companies_sender_lock on public.companies;
create trigger companies_sender_lock before insert or update on public.companies for each row execute function public.companies_sender_lock();
