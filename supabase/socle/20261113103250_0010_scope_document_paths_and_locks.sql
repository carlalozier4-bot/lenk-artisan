-- Socle LENK OS, migration 20261113103250 (0010_scope_document_paths_and_locks), copiée depuis l'historique de la base BTP.
CREATE OR REPLACE FUNCTION public.company_document_path_matches(_company uuid, _path text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT coalesce(_path IS NOT NULL AND split_part(_path,'/',1)=_company::text AND position('/' in _path)>0 AND length(split_part(_path,'/',2))>0 AND _path !~ '(^|/)(\.|\.\.)(/|$)' AND _path !~ '[\\]' AND position('%' in _path)=0 AND position('//' in _path)=0 AND right(_path,1)<>'/',false) $$;
REVOKE ALL ON FUNCTION public.company_document_path_matches(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.company_document_path_matches(uuid,text) TO authenticated,service_role;
ALTER TABLE public.signature_dossiers ADD CONSTRAINT dossier_document_company_path CHECK(document_path IS NULL OR public.company_document_path_matches(company_id,document_path)) NOT VALID;
ALTER TABLE public.signature_dossiers ADD CONSTRAINT dossier_signed_company_path CHECK(signed_path IS NULL OR public.company_document_path_matches(company_id,signed_path)) NOT VALID;
CREATE OR REPLACE FUNCTION public.document_company_access(_path text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.companies c WHERE c.owner_id=auth.uid() AND public.company_document_path_matches(c.id,_path)) $$;
CREATE OR REPLACE FUNCTION public.company_document_locked(_path text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.signature_dossiers d WHERE public.company_document_path_matches(d.company_id,_path) AND (d.document_path=_path OR d.signed_path=_path)) $$;
REVOKE ALL ON FUNCTION public.company_document_locked(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.company_document_locked(text) TO authenticated,service_role;
DROP POLICY company_documents_delete ON storage.objects;
CREATE POLICY company_documents_delete ON storage.objects FOR DELETE TO authenticated USING(bucket_id='company-documents' AND public.document_company_access(name) AND NOT public.company_document_locked(name));
CREATE OR REPLACE FUNCTION public.block_signed_document_delete() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF OLD.bucket_id='company-documents' AND public.company_document_locked(OLD.name) THEN RAISE EXCEPTION 'Document locked in signature dossier'; END IF; RETURN OLD; END $$;
COMMENT ON FUNCTION public.company_document_locked(text) IS 'Locks only exact paths belonging to the dossier company; ignores foreign legacy references.';
;
