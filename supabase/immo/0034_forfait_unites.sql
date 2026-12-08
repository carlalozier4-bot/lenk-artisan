-- Forfait au volume : un crédit = une unité (ex. un bien importé du fournisseur d'annonces).
alter table public.ai_tool_usage add column if not exists units integer not null default 1 check (units > 0);

create or replace function public.tool_authorize(_company uuid, _tool text, _free integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_used integer; v_credits integer;
begin
  perform pg_advisory_xact_lock(hashtext(_company::text || _tool));
  select coalesce(sum(units),0) into v_used from public.ai_tool_usage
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

create or replace function public.tool_status(_company uuid, _tool text, _free integer)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'used', (select coalesce(sum(units),0) from public.ai_tool_usage where company_id = _company and tool = _tool and not paid
             and created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris')),
    'free', _free,
    'credits', coalesce((select credits from public.ai_tool_credits where company_id = _company and tool = _tool), 0))
$$;

create or replace function public.tool_consume_units(_company uuid, _tool text, _free integer, _n integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_used integer; v_free_left integer; v_take_free integer; v_credits integer; v_take_paid integer;
begin
  if _n <= 0 then return jsonb_build_object('granted', 0); end if;
  perform pg_advisory_xact_lock(hashtext(_company::text || _tool));
  select coalesce(sum(units),0) into v_used from public.ai_tool_usage
    where company_id = _company and tool = _tool and not paid
      and created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris');
  v_free_left := greatest(0, _free - v_used);
  v_take_free := least(_n, v_free_left);
  if v_take_free > 0 then
    insert into public.ai_tool_usage(company_id, tool, paid, units) values (_company, _tool, false, v_take_free);
  end if;
  select coalesce(credits,0) into v_credits from public.ai_tool_credits where company_id = _company and tool = _tool;
  v_take_paid := least(_n - v_take_free, coalesce(v_credits,0));
  if v_take_paid > 0 then
    update public.ai_tool_credits set credits = credits - v_take_paid where company_id = _company and tool = _tool;
    insert into public.ai_tool_usage(company_id, tool, paid, units) values (_company, _tool, true, v_take_paid);
  end if;
  return jsonb_build_object('granted', v_take_free + v_take_paid, 'free', v_take_free, 'paid', v_take_paid);
end $$;
revoke all on function public.tool_consume_units(uuid,text,integer,integer) from public, anon, authenticated;
grant execute on function public.tool_consume_units(uuid,text,integer,integer) to service_role;
