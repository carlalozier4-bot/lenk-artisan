GRANT EXECUTE ON FUNCTION public.company_document_path_matches(uuid,text) TO PUBLIC;
COMMENT ON FUNCTION public.company_document_path_matches(uuid,text) IS 'Pure immutable path validation only; reads no data and grants no company access. Callable by constraint evaluators.';
ALTER TABLE public.signature_dossiers VALIDATE CONSTRAINT dossier_document_company_path;
ALTER TABLE public.signature_dossiers VALIDATE CONSTRAINT dossier_signed_company_path;