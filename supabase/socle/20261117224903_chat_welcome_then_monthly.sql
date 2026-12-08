-- Socle LENK OS, migration 20261117224903 (chat_welcome_then_monthly), copiée depuis l'historique de la base BTP.
create or replace function public.chat_status(_company uuid)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  with m as (select (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris') as start)
  select jsonb_build_object(
    'used', (select count(*) from public.ai_usage u, m where u.company_id = c.id and u.kind = 'assistant_chat' and u.created_at >= m.start),
    'free', case
      when c.created_at >= (select start from m) then 4
      else 2 + greatest(0, 4 - (select count(*) from public.ai_usage u, m where u.company_id = c.id and u.kind = 'assistant_chat' and u.created_at < m.start)::int)
    end,
    'credits', c.chat_credits)
  from public.companies c
  where c.id = _company and public.can_access_company(c.id, 'invoices')
$$;
;
