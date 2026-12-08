-- Socle LENK OS, migration 20261113103252 (0011_allow_pure_path_validation), copiée depuis l'historique de la base BTP.
GRANT EXECUTE ON FUNCTION public.company_document_path_matches(uuid,text) TO PUBLIC;
COMMENT ON FUNCTION public.company_document_path_matches(uuid,text) IS 'Pure immutable path validation only; reads no data and grants no company access. Callable by constraint evaluators.';
ALTER TABLE public.signature_dossiers VALIDATE CONSTRAINT dossier_document_company_path;
ALTER TABLE public.signature_dossiers VALIDATE CONSTRAINT dossier_signed_company_path;
;
