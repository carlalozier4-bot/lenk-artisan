-- Socle LENK OS, migration 20261113103159 (0002_restrict_internal_trigger_functions), copiée depuis l'historique de la base BTP.
REVOKE ALL ON FUNCTION public.protect_company_identity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.block_signed_document_delete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.can_access_company(uuid,text) FROM anon;
REVOKE ALL ON FUNCTION public.document_company_access(text) FROM anon;
;
