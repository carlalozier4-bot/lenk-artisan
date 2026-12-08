-- Socle LENK OS, migration 20261115202825 (0061_statement_analyses), copiée depuis l'historique de la base BTP.
alter table public.companies add column if not exists analysis_credits integer not null default 0 check (analysis_credits >= 0);

create table public.statement_analyses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  statement_id uuid not null unique references public.bank_statements(id) on delete cascade,
  summary text not null default '',
  categories jsonb not null default '[]'::jsonb,
  line_categories jsonb not null default '{}'::jsonb,
  remarks jsonb not null default '[]'::jsonb,
  expense_total numeric(14,2) not null default 0,
  income_total numeric(14,2) not null default 0,
  period_start date,
  period_end date,
  consumed_credit boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index statement_analyses_company on public.statement_analyses (company_id, created_at desc);
alter table public.statement_analyses enable row level security;
create policy statement_analyses_read on public.statement_analyses for select to authenticated using (public.can_access_company(company_id, 'invoices'));
grant select on public.statement_analyses to authenticated;
grant select, insert, update, delete on public.statement_analyses to service_role;

-- Les analyses de relevés ne comptent pas dans les lectures IA de factures.
create or replace function public.ai_quota_status(_company uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'used', (select count(*) from public.ai_usage u where u.company_id = c.id and u.kind not like 'assistant_chat%' and u.kind not like 'statement_analysis%' and u.created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris')),
    'quota', coalesce(c.ai_quota_override,
                      (select q.monthly_quota from public.ai_plan_quotas q where q.plan = coalesce(nullif(c.plan,''),'essai')),
                      (select q.monthly_quota from public.ai_plan_quotas q where q.plan = 'essai'),
                      10),
    'credits', c.ai_credits,
    'unlimited', c.ai_unlimited)
  from public.companies c
  where c.id = _company and public.can_access_company(c.id, 'invoices')
$$;

-- 2 analyses de relevé offertes par entreprise, puis crédits achetés.
create or replace function public.analysis_status(_company uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('used', (select count(*) from public.statement_analyses a where a.company_id = c.id), 'free', 2, 'credits', c.analysis_credits)
  from public.companies c where c.id = _company and public.can_access_company(c.id, 'invoices')
$$;

create or replace function public.analysis_authorize(_company uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare s jsonb; got int;
begin
  perform 1 from public.companies c where c.id = _company and public.can_access_company(c.id, 'invoices') for update;
  if not found then return null; end if;
  s := public.analysis_status(_company);
  if (s->>'used')::int < (s->>'free')::int then return s || jsonb_build_object('allowed', true, 'consumed_credit', false); end if;
  update public.companies set analysis_credits = analysis_credits - 1 where id = _company and analysis_credits > 0 returning analysis_credits into got;
  if found then return s || jsonb_build_object('allowed', true, 'consumed_credit', true, 'credits', got); end if;
  return s || jsonb_build_object('allowed', false, 'consumed_credit', false);
end $$;

create or replace function public.analysis_refund(_company uuid) returns void
language sql security definer set search_path to 'public' as $$
  update public.companies c set analysis_credits = analysis_credits + 1 where c.id = _company
$$;

create or replace function public.grant_analysis_credits(_company uuid, _credits integer, _pack text, _session text) returns boolean
language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.ai_credit_grants(stripe_session_id, company_id, pack, credits) values (_session, _company, _pack, _credits);
  update public.companies set analysis_credits = analysis_credits + _credits where id = _company;
  return true;
exception when unique_violation then return false;
end $$;

revoke all on function public.analysis_status(uuid), public.analysis_authorize(uuid), public.analysis_refund(uuid), public.grant_analysis_credits(uuid,integer,text,text) from public, anon;
grant execute on function public.analysis_status(uuid), public.analysis_authorize(uuid) to authenticated, service_role;
grant execute on function public.analysis_refund(uuid), public.grant_analysis_credits(uuid,integer,text,text) to service_role;
;
