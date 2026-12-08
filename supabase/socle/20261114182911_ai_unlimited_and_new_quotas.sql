-- Socle LENK OS, migration 20261114182911 (ai_unlimited_and_new_quotas), copiée depuis l'historique de la base BTP.
alter table public.companies
  add column if not exists ai_unlimited boolean not null default false,
  add column if not exists ai_unlimited_subscription_id text;

create or replace function public.protect_company_identity() returns trigger language plpgsql set search_path to 'public' as $$
BEGIN
  IF current_user IN ('authenticated','anon') AND (
       NEW.owner_id IS DISTINCT FROM OLD.owner_id
    OR NEW.subscription_status IS DISTINCT FROM OLD.subscription_status
    OR NEW.plan IS DISTINCT FROM OLD.plan
    OR NEW.stripe_customer_id IS DISTINCT FROM OLD.stripe_customer_id
    OR NEW.stripe_subscription_id IS DISTINCT FROM OLD.stripe_subscription_id
    OR NEW.plan_since IS DISTINCT FROM OLD.plan_since
    OR NEW.commitment_ends_on IS DISTINCT FROM OLD.commitment_ends_on
    OR NEW.trial_ends_on IS DISTINCT FROM OLD.trial_ends_on
    OR NEW.ai_quota_override IS DISTINCT FROM OLD.ai_quota_override
    OR NEW.ai_credits IS DISTINCT FROM OLD.ai_credits
    OR NEW.ai_unlimited IS DISTINCT FROM OLD.ai_unlimited
    OR NEW.ai_unlimited_subscription_id IS DISTINCT FROM OLD.ai_unlimited_subscription_id
  ) THEN RAISE EXCEPTION 'Company owner and subscription are managed fields'; END IF;
  RETURN NEW;
END $$;

drop policy companies_owner_insert on public.companies;
create policy companies_owner_insert on public.companies for insert to authenticated with check (
  owner_id = auth.uid() and subscription_status = 'trial' and plan is null and stripe_customer_id is null
  and stripe_subscription_id is null and trial_ends_on <= (current_date + 14)
  and ai_quota_override is null and ai_credits = 0 and ai_unlimited = false and ai_unlimited_subscription_id is null);

create or replace function public.ai_quota_status(_company uuid) returns jsonb language sql stable security definer set search_path to 'public' as $$
  SELECT jsonb_build_object(
    'used', (SELECT count(*) FROM public.ai_usage u WHERE u.company_id = c.id AND u.created_at >= (date_trunc('month', now() AT TIME ZONE 'Europe/Paris') AT TIME ZONE 'Europe/Paris')),
    'quota', coalesce(c.ai_quota_override,
                      (SELECT q.monthly_quota FROM public.ai_plan_quotas q WHERE q.plan = coalesce(nullif(c.plan,''),'essai')),
                      (SELECT q.monthly_quota FROM public.ai_plan_quotas q WHERE q.plan = 'essai'),
                      10),
    'credits', c.ai_credits,
    'unlimited', c.ai_unlimited)
  FROM public.companies c
  WHERE c.id = _company AND public.can_access_company(c.id, 'invoices')
$$;

create or replace function public.ai_authorize(_company uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
DECLARE s jsonb; used int; quota int; got int; unl boolean;
BEGIN
  PERFORM 1 FROM public.companies c WHERE c.id = _company AND public.can_access_company(c.id, 'invoices') FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  s := public.ai_quota_status(_company); used := (s->>'used')::int; quota := (s->>'quota')::int; unl := coalesce((s->>'unlimited')::boolean, false);
  IF unl OR used < quota THEN RETURN s || jsonb_build_object('allowed', true, 'consumed_credit', false); END IF;
  UPDATE public.companies SET ai_credits = ai_credits - 1 WHERE id = _company AND ai_credits > 0 RETURNING ai_credits INTO got;
  IF FOUND THEN RETURN s || jsonb_build_object('allowed', true, 'consumed_credit', true, 'credits', got); END IF;
  RETURN s || jsonb_build_object('allowed', false, 'consumed_credit', false);
END $$;

drop function public.admin_ai_overview();
create function public.admin_ai_overview()
returns table (company_id uuid, name text, plan text, subscription_status text, quota integer, quota_override integer, credits integer, unlimited boolean, used bigint, input_tokens bigint, output_tokens bigint)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.plan, c.subscription_status,
    coalesce(c.ai_quota_override, q.monthly_quota, (select monthly_quota from public.ai_plan_quotas where plan = 'essai'), 10)::integer,
    c.ai_quota_override::integer, coalesce(c.ai_credits, 0)::integer, c.ai_unlimited,
    coalesce(u.n, 0), coalesce(u.i, 0), coalesce(u.o, 0)
  from public.companies c
  left join public.ai_plan_quotas q on q.plan = c.plan
  left join lateral (
    select count(*) n, coalesce(sum(input_tokens), 0) i, coalesce(sum(output_tokens), 0) o
    from public.ai_usage a
    where a.company_id = c.id
      and a.created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris')
  ) u on true
  order by coalesce(u.n, 0) desc, c.name;
$$;
revoke execute on function public.admin_ai_overview() from public, anon, authenticated;
grant execute on function public.admin_ai_overview() to service_role;

update public.ai_plan_quotas set monthly_quota = 0 where plan in ('autonome','visio');
;
