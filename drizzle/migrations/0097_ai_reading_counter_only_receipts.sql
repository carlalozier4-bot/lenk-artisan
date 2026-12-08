-- Appliquée via Supabase (apply_migration 0097_ai_reading_counter_only_receipts).
-- Le compteur « lectures IA des justificatifs » comptait aussi les commandes vocales (voice_*), la transcription,
-- les rapprochements bancaires et les appels de continuation (*_suite) : d'où des affichages « 7 sur 5 ».
-- Il ne compte plus que les lectures de justificatifs ; chaque outil IA a son propre compteur.
create or replace function public.ai_quota_status(_company uuid)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'used', (select count(*) from public.ai_usage u where u.company_id = c.id
              and u.kind not like 'assistant_chat%' and u.kind not like 'statement%'
              and u.kind not like 'voice%' and u.kind <> 'transcription' and u.kind <> 'bank_matching'
              and u.kind not like '%\_suite'
              and u.created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris')),
    'quota', coalesce(c.ai_quota_override,
                      (select q.monthly_quota from public.ai_plan_quotas q where q.plan = coalesce(nullif(c.plan,''),'essai')),
                      (select q.monthly_quota from public.ai_plan_quotas q where q.plan = 'essai'),
                      5),
    'credits', c.ai_credits,
    'unlimited', c.ai_unlimited)
  from public.companies c
  where c.id = _company and public.can_access_company(c.id, 'invoices')
$$;
