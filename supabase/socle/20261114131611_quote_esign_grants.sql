-- Socle LENK OS, migration 20261114131611 (quote_esign_grants), copiée depuis l'historique de la base BTP.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quote_signature_codes TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quote_events TO service_role;
GRANT SELECT ON public.quote_events TO authenticated;
;
