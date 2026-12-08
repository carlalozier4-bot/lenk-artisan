-- Socle LENK OS, migration 20261115201307 (0060_chat_credits_and_rental_inbox), copiée depuis l'historique de la base BTP.
alter table public.companies add column if not exists chat_credits integer not null default 0 check (chat_credits >= 0);

-- Les lectures de justificatifs ne comptent plus les messages du chat.
create or replace function public.ai_quota_status(_company uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'used', (select count(*) from public.ai_usage u where u.company_id = c.id and u.kind not like 'assistant_chat%' and u.created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris')),
    'quota', coalesce(c.ai_quota_override,
                      (select q.monthly_quota from public.ai_plan_quotas q where q.plan = coalesce(nullif(c.plan,''),'essai')),
                      (select q.monthly_quota from public.ai_plan_quotas q where q.plan = 'essai'),
                      10),
    'credits', c.ai_credits,
    'unlimited', c.ai_unlimited)
  from public.companies c
  where c.id = _company and public.can_access_company(c.id, 'invoices')
$$;

-- Chat : 4 messages offerts par mois, puis crédits de messages achetés.
create or replace function public.chat_status(_company uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'used', (select count(*) from public.ai_usage u where u.company_id = c.id and u.kind = 'assistant_chat' and u.created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris')),
    'free', 4,
    'credits', c.chat_credits)
  from public.companies c
  where c.id = _company and public.can_access_company(c.id, 'invoices')
$$;

create or replace function public.chat_authorize(_company uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare s jsonb; used int; free int; got int;
begin
  perform 1 from public.companies c where c.id = _company and public.can_access_company(c.id, 'invoices') for update;
  if not found then return null; end if;
  s := public.chat_status(_company); used := (s->>'used')::int; free := (s->>'free')::int;
  if used < free then return s || jsonb_build_object('allowed', true, 'consumed_credit', false); end if;
  update public.companies set chat_credits = chat_credits - 1 where id = _company and chat_credits > 0 returning chat_credits into got;
  if found then return s || jsonb_build_object('allowed', true, 'consumed_credit', true, 'credits', got); end if;
  return s || jsonb_build_object('allowed', false, 'consumed_credit', false);
end $$;

create or replace function public.chat_refund_credit(_company uuid) returns void
language sql security definer set search_path to 'public' as $$
  update public.companies c set chat_credits = chat_credits + 1 where c.id = _company
$$;

create or replace function public.grant_chat_credits(_company uuid, _credits integer, _pack text, _session text) returns boolean
language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.ai_credit_grants(stripe_session_id, company_id, pack, credits) values (_session, _company, _pack, _credits);
  update public.companies set chat_credits = chat_credits + _credits where id = _company;
  return true;
exception when unique_violation then return false;
end $$;

revoke all on function public.chat_status(uuid), public.chat_authorize(uuid), public.chat_refund_credit(uuid), public.grant_chat_credits(uuid,integer,text,text) from public, anon;
grant execute on function public.chat_status(uuid), public.chat_authorize(uuid) to authenticated, service_role;
grant execute on function public.chat_refund_credit(uuid), public.grant_chat_credits(uuid,integer,text,text) to service_role;

-- Factures lues par l'IA qui concernent une location : à classer par l'utilisateur dans la bonne fiche.
create table public.pending_rental_invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  supplier text not null default '',
  number text not null default '',
  invoice_date date,
  amount_ht numeric(12,2) not null default 0 check (amount_ht >= 0),
  amount_ttc numeric(12,2) not null default 0 check (amount_ttc >= 0),
  storage_path text,
  file_name text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  check (storage_path is null or storage_path like company_id::text || '/%')
);
create index pending_rental_invoices_company on public.pending_rental_invoices (company_id, created_at desc);
alter table public.pending_rental_invoices enable row level security;
create policy pending_rental_invoices_access on public.pending_rental_invoices for all to authenticated
  using (public.can_access_company(company_id, 'expenses')) with check (public.can_access_company(company_id, 'expenses'));
grant select, insert, update, delete on public.pending_rental_invoices to authenticated, service_role;
;
