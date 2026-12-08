-- Socle LENK OS, migration 20261114163323 (revoke_execute_trigger_functions), copiée depuis l'historique de la base BTP.
REVOKE EXECUTE ON FUNCTION public.create_balance_invoice(), public.create_deposit_invoice(), public.plan_signed_quote(), public.project_steps_after(), public.project_steps_on_signature() FROM PUBLIC, anon, authenticated;
;
