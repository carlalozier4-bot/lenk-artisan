-- Le décompte « Lectures IA des justificatifs » ne compte plus que les lectures de justificatifs :
-- la veille, l'assistant fiscal, les courriers et les comptes rendus ne consomment plus ce quota.
create or replace function public.ai_quota_status(_company uuid)
returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select jsonb_build_object(
    'used', (select count(*) from public.ai_usage u where u.company_id = c.id
              and u.kind not like 'assistant_%' and u.kind not like 'statement%'
              and u.kind not like 'voice%' and u.kind <> 'transcription' and u.kind <> 'bank_matching'
              and u.kind <> 'trade_news' and u.kind <> 'legal_letter' and u.kind <> 'site_report'
              and u.kind not like 'document\_%' and u.kind not like '%\_suite'
              and u.created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris')),
    'quota', coalesce(c.ai_quota_override,
                      (select q.monthly_quota from public.ai_plan_quotas q where q.plan = coalesce(nullif(c.plan,''),'essai')),
                      (select q.monthly_quota from public.ai_plan_quotas q where q.plan = 'essai'),
                      5),
    'credits', c.ai_credits,
    'unlimited', c.ai_unlimited)
  from public.companies c
  where c.id = _company and public.can_access_company(c.id, 'invoices')
$function$;
