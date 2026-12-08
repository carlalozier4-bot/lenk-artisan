-- Socle LENK OS, migration 20261118154921 (security_hardening_functions), copiée depuis l'historique de la base BTP.
-- Fonctions de déclencheur : jamais appelables par l'API (le déclencheur s'exécute sans droit EXECUTE de l'appelant).
revoke execute on function public.bank_statements_guard() from public, anon, authenticated;
revoke execute on function public.ledger_before_insert() from public, anon, authenticated;
revoke execute on function public.ledger_forbid_change() from public, anon, authenticated;
-- search_path figé sur les fonctions signalées.
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('time_punches_immutable','site_photos_immutable','terms_acceptances_immutable','acc_lines_lock','acc_lines_year_locked','payslip_freeze','einvoice_consents_immutable','voice_allowance')
  loop execute format('alter function %s set search_path = public, pg_temp', r.sig); end loop;
end $$;
;
