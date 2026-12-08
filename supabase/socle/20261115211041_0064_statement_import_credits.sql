-- Socle LENK OS, migration 20261115211041 (0064_statement_import_credits), copiée depuis l'historique de la base BTP.
alter table public.companies add column if not exists import_credits integer not null default 0 check (import_credits >= 0);
create or replace function public.import_authorize(_company uuid) returns boolean language plpgsql security definer set search_path to 'public' as $$
declare got int;
begin
  update public.companies set import_credits = import_credits - 1 where id = _company and import_credits > 0 returning import_credits into got;
  return found;
end $$;
create or replace function public.import_refund(_company uuid) returns void language sql security definer set search_path to 'public' as $$
  update public.companies set import_credits = import_credits + 1 where id = _company
$$;
create or replace function public.grant_import_credits(_company uuid, _credits integer, _pack text, _session text) returns boolean language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.ai_credit_grants(stripe_session_id, company_id, pack, credits) values (_session, _company, _pack, _credits);
  update public.companies set import_credits = import_credits + _credits where id = _company;
  return true;
exception when unique_violation then return false;
end $$;
revoke all on function public.import_authorize(uuid), public.import_refund(uuid), public.grant_import_credits(uuid,integer,text,text) from public, anon, authenticated;
grant execute on function public.import_authorize(uuid), public.import_refund(uuid), public.grant_import_credits(uuid,integer,text,text) to service_role;
;
