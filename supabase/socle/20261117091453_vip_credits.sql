-- Socle LENK OS, migration 20261117091453 (vip_credits), copiée depuis l'historique de la base BTP.
alter table public.companies add column if not exists vip_credits integer not null default 0 check (vip_credits >= 0);

create or replace function public.grant_vip_credits(_company uuid, _credits integer, _pack text, _session text)
returns boolean language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.ai_credit_grants(stripe_session_id, company_id, pack, credits) values (_session, _company, _pack, _credits);
  update public.companies set vip_credits = vip_credits + _credits where id = _company;
  return true;
exception when unique_violation then return false;
end $$;

create or replace function public.vip_consume_credit(_company uuid)
returns boolean language plpgsql security definer set search_path to 'public' as $$
declare n integer;
begin
  update public.companies set vip_credits = vip_credits - 1 where id = _company and vip_credits > 0;
  get diagnostics n = row_count;
  return n > 0;
end $$;

revoke all on function public.grant_vip_credits(uuid, integer, text, text) from public, anon, authenticated;
revoke all on function public.vip_consume_credit(uuid) from public, anon, authenticated;
grant execute on function public.grant_vip_credits(uuid, integer, text, text) to service_role;
grant execute on function public.vip_consume_credit(uuid) to service_role;

-- Les compteurs de crédits ne se modifient que par le serveur (webhook Stripe, fonctions dédiées), jamais depuis le navigateur.
create or replace function public.protect_company_identity() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if current_user in ('authenticated','anon') and (
       new.owner_id is distinct from old.owner_id
    or new.subscription_status is distinct from old.subscription_status
    or new.plan is distinct from old.plan
    or new.stripe_customer_id is distinct from old.stripe_customer_id
    or new.stripe_subscription_id is distinct from old.stripe_subscription_id
    or new.plan_since is distinct from old.plan_since
    or new.commitment_ends_on is distinct from old.commitment_ends_on
    or new.trial_ends_on is distinct from old.trial_ends_on
    or new.ai_quota_override is distinct from old.ai_quota_override
    or new.ai_credits is distinct from old.ai_credits
    or new.ai_unlimited is distinct from old.ai_unlimited
    or new.ai_unlimited_subscription_id is distinct from old.ai_unlimited_subscription_id
    or new.chat_credits is distinct from old.chat_credits
    or new.analysis_credits is distinct from old.analysis_credits
    or new.import_credits is distinct from old.import_credits
    or new.vip_credits is distinct from old.vip_credits
  ) then raise exception 'Company owner and subscription are managed fields'; end if;
  return new;
end $$;
;
