-- Appliquée via Supabase (apply_migration fiscal_credits_and_company_insert_guard).
-- 1) Conseiller fiscal IA : crédits achetés + messages offerts du mois.
-- 2) Correctif de sécurité : à la création d'une entreprise, un utilisateur connecté ne peut plus s'attribuer lui-même des crédits ou un abonnement.
alter table public.companies add column if not exists fiscal_credits integer not null default 0 check (fiscal_credits >= 0);

create or replace function public.protect_company_identity() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if current_user in ('authenticated','anon') and (
       new.owner_id is distinct from old.owner_id or new.subscription_status is distinct from old.subscription_status or new.plan is distinct from old.plan
    or new.stripe_customer_id is distinct from old.stripe_customer_id or new.stripe_subscription_id is distinct from old.stripe_subscription_id
    or new.plan_since is distinct from old.plan_since or new.commitment_ends_on is distinct from old.commitment_ends_on or new.trial_ends_on is distinct from old.trial_ends_on
    or new.ai_quota_override is distinct from old.ai_quota_override or new.ai_credits is distinct from old.ai_credits or new.ai_unlimited is distinct from old.ai_unlimited
    or new.ai_unlimited_subscription_id is distinct from old.ai_unlimited_subscription_id or new.chat_credits is distinct from old.chat_credits
    or new.analysis_credits is distinct from old.analysis_credits or new.import_credits is distinct from old.import_credits or new.vip_credits is distinct from old.vip_credits
    or new.fiscal_credits is distinct from old.fiscal_credits
  ) then raise exception 'Company owner and subscription are managed fields'; end if;
  return new;
end $$;

create or replace function public.protect_company_insert() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if current_user in ('authenticated','anon') and (
       coalesce(new.ai_credits,0) <> 0 or coalesce(new.chat_credits,0) <> 0 or coalesce(new.analysis_credits,0) <> 0 or coalesce(new.import_credits,0) <> 0
    or coalesce(new.vip_credits,0) <> 0 or coalesce(new.fiscal_credits,0) <> 0 or new.plan_since is not null or new.commitment_ends_on is not null
  ) then raise exception 'Credits and subscription fields are managed by the server'; end if;
  return new;
end $$;
drop trigger if exists protect_company_insert on public.companies;
create trigger protect_company_insert before insert on public.companies for each row execute function public.protect_company_insert();
revoke execute on function public.protect_company_insert() from public, anon, authenticated;

-- Messages offerts : 3 par mois (hors crédits). Statut, autorisation atomique, remboursement et attribution (Stripe) ; les deux derniers réservés au serveur.
create or replace function public.fiscal_status(_company uuid) returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'used', (select count(*) from public.ai_usage u where u.company_id = c.id and u.kind = 'assistant_fiscal' and u.created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris')),
    'free', 3, 'credits', c.fiscal_credits)
  from public.companies c where c.id = _company and public.is_company_owner(c.id)
$$;
create or replace function public.fiscal_authorize(_company uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare s jsonb; got int;
begin
  perform 1 from public.companies c where c.id = _company and public.is_company_owner(c.id) for update;
  if not found then return null; end if;
  s := public.fiscal_status(_company);
  if (s->>'used')::int < (s->>'free')::int then return s || jsonb_build_object('allowed', true, 'consumed_credit', false); end if;
  update public.companies set fiscal_credits = fiscal_credits - 1 where id = _company and fiscal_credits > 0 returning fiscal_credits into got;
  if found then return s || jsonb_build_object('allowed', true, 'consumed_credit', true, 'credits', got); end if;
  return s || jsonb_build_object('allowed', false, 'consumed_credit', false);
end $$;
create or replace function public.fiscal_refund_credit(_company uuid) returns void language sql security definer set search_path to 'public' as $$
  update public.companies set fiscal_credits = fiscal_credits + 1 where id = _company
$$;
create or replace function public.grant_fiscal_credits(_company uuid, _credits integer, _pack text, _session text) returns boolean language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.ai_credit_grants(stripe_session_id, company_id, pack, credits) values (_session, _company, _pack, _credits);
  update public.companies set fiscal_credits = fiscal_credits + _credits where id = _company;
  return true;
exception when unique_violation then return false;
end $$;
revoke execute on function public.fiscal_status(uuid), public.fiscal_authorize(uuid), public.fiscal_refund_credit(uuid), public.grant_fiscal_credits(uuid, integer, text, text) from public, anon, authenticated;
grant execute on function public.fiscal_status(uuid), public.fiscal_authorize(uuid) to authenticated;
grant execute on function public.fiscal_status(uuid), public.fiscal_authorize(uuid), public.fiscal_refund_credit(uuid), public.grant_fiscal_credits(uuid, integer, text, text) to service_role;
revoke execute on function public.create_credit_note(uuid,uuid,numeric,text) from public, anon;
grant execute on function public.create_credit_note(uuid,uuid,numeric,text) to authenticated;
