-- Socle LENK OS, migration 20261118162306 (fiscal_one_free_question_per_month), copiée depuis l'historique de la base BTP.
create or replace function public.fiscal_status(_company uuid) returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'used', (select count(*) from public.ai_usage u where u.company_id = c.id and u.kind = 'assistant_fiscal' and u.created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris')),
    'free', 1, 'credits', c.fiscal_credits)
  from public.companies c where c.id = _company and public.is_company_owner(c.id)
$$;
;
