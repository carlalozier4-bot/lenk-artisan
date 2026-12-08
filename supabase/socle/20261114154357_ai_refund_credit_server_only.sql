-- Socle LENK OS, migration 20261114154357 (ai_refund_credit_server_only), copiée depuis l'historique de la base BTP.
CREATE OR REPLACE FUNCTION public.ai_refund_credit(_company uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.companies c SET ai_credits = ai_credits + 1 WHERE c.id = _company
$$;
REVOKE ALL ON FUNCTION public.ai_refund_credit(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_refund_credit(uuid) TO service_role;
;
