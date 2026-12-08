-- Messages de l'assistant : 4 offerts à l'inscription (une seule fois), puis 2 offerts par mois.
--  * mois d'inscription : 4 messages offerts ;
--  * mois suivants : 2 messages offerts + ce qu'il reste des 4 de bienvenue (les 4 premiers messages de l'histoire de l'entreprise les consomment).
-- Les crédits achetés (chat_credits) ne sont jamais touchés : ils se reportent d'un mois sur l'autre.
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
