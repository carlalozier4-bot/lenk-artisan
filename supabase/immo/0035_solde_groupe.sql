-- Solde de groupe : une agence « centrale » achète les crédits du catalogue, ses agences rattachées les consomment.
create table if not exists public.ai_credit_pool_codes (
  pool_company uuid primary key references public.companies(id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.ai_credit_pool_links (
  member_company uuid primary key references public.companies(id) on delete cascade,
  pool_company uuid not null references public.companies(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (member_company <> pool_company)
);
create index if not exists ai_credit_pool_links_pool_idx on public.ai_credit_pool_links(pool_company);
alter table public.ai_credit_pool_codes enable row level security;
alter table public.ai_credit_pool_links enable row level security;
revoke all on public.ai_credit_pool_codes, public.ai_credit_pool_links from anon, authenticated;

create or replace function public.tool_status(_company uuid, _tool text, _free integer)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'used', (select coalesce(sum(units),0) from public.ai_tool_usage where company_id = _company and tool = _tool and not paid
             and created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris')),
    'free', _free,
    'credits', coalesce((select credits from public.ai_tool_credits where company_id = _company and tool = _tool), 0)
      + case when _tool = 'catalogue' then coalesce((select c.credits from public.ai_credit_pool_links l
          join public.ai_tool_credits c on c.company_id = l.pool_company and c.tool = _tool
          where l.member_company = _company), 0) else 0 end)
$$;

create or replace function public.tool_consume_units(_company uuid, _tool text, _free integer, _n integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_used integer; v_take_free integer; v_own integer; v_take_own integer; v_pool uuid; v_pool_credits integer; v_take_pool integer; v_left integer;
begin
  if _n <= 0 then return jsonb_build_object('granted', 0); end if;
  v_pool := case when _tool = 'catalogue' then (select pool_company from public.ai_credit_pool_links where member_company = _company) end;
  perform pg_advisory_xact_lock(hashtext(_company::text || _tool));
  if v_pool is not null then perform pg_advisory_xact_lock(hashtext(v_pool::text || _tool)); end if;
  select coalesce(sum(units),0) into v_used from public.ai_tool_usage
    where company_id = _company and tool = _tool and not paid
      and created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris');
  v_take_free := least(_n, greatest(0, _free - v_used));
  if v_take_free > 0 then
    insert into public.ai_tool_usage(company_id, tool, paid, units) values (_company, _tool, false, v_take_free);
  end if;
  v_left := _n - v_take_free;
  select coalesce(credits,0) into v_own from public.ai_tool_credits where company_id = _company and tool = _tool;
  v_take_own := least(v_left, coalesce(v_own,0));
  if v_take_own > 0 then
    update public.ai_tool_credits set credits = credits - v_take_own where company_id = _company and tool = _tool;
    insert into public.ai_tool_usage(company_id, tool, paid, units) values (_company, _tool, true, v_take_own);
  end if;
  v_left := v_left - v_take_own;
  v_take_pool := 0;
  if v_pool is not null and v_left > 0 then
    select coalesce(credits,0) into v_pool_credits from public.ai_tool_credits where company_id = v_pool and tool = _tool;
    v_take_pool := least(v_left, coalesce(v_pool_credits,0));
    if v_take_pool > 0 then
      update public.ai_tool_credits set credits = credits - v_take_pool where company_id = v_pool and tool = _tool;
      insert into public.ai_tool_usage(company_id, tool, paid, units) values (_company, _tool, true, v_take_pool);
    end if;
  end if;
  return jsonb_build_object('granted', v_take_free + v_take_own + v_take_pool, 'free', v_take_free, 'paid', v_take_own + v_take_pool);
end $$;
revoke all on function public.tool_consume_units(uuid,text,integer,integer) from public, anon, authenticated;
grant execute on function public.tool_consume_units(uuid,text,integer,integer) to service_role;
