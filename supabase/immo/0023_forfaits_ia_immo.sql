-- Forfaits IA propres à LENK Immo : lecture des diagnostics et dictées des comptes rendus de gestion.
-- Chaque outil a son quota offert mensuel et son solde de crédits achetés (sans expiration), séparés des autres catégories.
alter table public.immo_diagnostics add column if not exists source_path text;

create table if not exists public.ai_tool_credits (
  company_id uuid not null references public.companies(id) on delete cascade,
  tool text not null check (tool in ('diagnostics','dictees')),
  credits integer not null default 0 check (credits >= 0),
  primary key (company_id, tool)
);
create table if not exists public.ai_tool_usage (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  tool text not null check (tool in ('diagnostics','dictees')),
  paid boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists ai_tool_usage_idx on public.ai_tool_usage(company_id, tool, created_at desc);
create table if not exists public.ai_tool_grants (
  session_id text primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  tool text not null,
  pack text not null,
  credits integer not null,
  created_at timestamptz not null default now()
);
alter table public.ai_tool_credits enable row level security;
alter table public.ai_tool_usage enable row level security;
alter table public.ai_tool_grants enable row level security;
revoke all on public.ai_tool_credits, public.ai_tool_usage, public.ai_tool_grants from anon, authenticated;
grant all on public.ai_tool_credits, public.ai_tool_usage, public.ai_tool_grants to service_role;

create or replace function public.tool_authorize(_company uuid, _tool text, _free integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_used integer; v_credits integer;
begin
  perform pg_advisory_xact_lock(hashtext(_company::text || _tool));
  select count(*) into v_used from public.ai_tool_usage
    where company_id = _company and tool = _tool and not paid
      and created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris');
  if v_used < _free then
    insert into public.ai_tool_usage(company_id, tool, paid) values (_company, _tool, false);
    return jsonb_build_object('allowed', true, 'consumed_credit', false, 'used', v_used + 1, 'free', _free);
  end if;
  update public.ai_tool_credits set credits = credits - 1
    where company_id = _company and tool = _tool and credits > 0 returning credits into v_credits;
  if found then
    insert into public.ai_tool_usage(company_id, tool, paid) values (_company, _tool, true);
    return jsonb_build_object('allowed', true, 'consumed_credit', true, 'credits', v_credits);
  end if;
  return jsonb_build_object('allowed', false, 'used', v_used, 'free', _free);
end $$;

create or replace function public.tool_refund(_company uuid, _tool text, _paid boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if _paid then
    insert into public.ai_tool_credits(company_id, tool, credits) values (_company, _tool, 1)
      on conflict (company_id, tool) do update set credits = public.ai_tool_credits.credits + 1;
  end if;
  delete from public.ai_tool_usage where id = (
    select id from public.ai_tool_usage where company_id = _company and tool = _tool and paid = _paid
    order by created_at desc limit 1);
end $$;

create or replace function public.tool_grant(_company uuid, _tool text, _credits integer, _pack text, _session text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  insert into public.ai_tool_grants(session_id, company_id, tool, pack, credits)
    values (_session, _company, _tool, _pack, _credits) on conflict (session_id) do nothing;
  if not found then return false; end if;
  insert into public.ai_tool_credits(company_id, tool, credits) values (_company, _tool, _credits)
    on conflict (company_id, tool) do update set credits = public.ai_tool_credits.credits + _credits;
  return true;
end $$;

create or replace function public.tool_status(_company uuid, _tool text, _free integer)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'used', (select count(*) from public.ai_tool_usage where company_id = _company and tool = _tool and not paid
             and created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris')),
    'free', _free,
    'credits', coalesce((select credits from public.ai_tool_credits where company_id = _company and tool = _tool), 0))
$$;
revoke all on function public.tool_authorize(uuid,text,integer), public.tool_refund(uuid,text,boolean),
  public.tool_grant(uuid,text,integer,text,text), public.tool_status(uuid,text,integer) from public, anon, authenticated;
grant execute on function public.tool_authorize(uuid,text,integer), public.tool_refund(uuid,text,boolean),
  public.tool_grant(uuid,text,integer,text,text), public.tool_status(uuid,text,integer) to service_role;
