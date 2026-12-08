-- Socle LENK OS, migration 20261113103157 (0001_btp_document_storage_security), copiée depuis l'historique de la base BTP.
CREATE FUNCTION public.document_company_access(_path text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$ DECLARE cid uuid; BEGIN BEGIN cid := split_part(_path,'/',1)::uuid; EXCEPTION WHEN invalid_text_representation THEN RETURN false; END; RETURN EXISTS(SELECT 1 FROM public.companies c WHERE c.id=cid AND c.owner_id=auth.uid()); END $$;
REVOKE ALL ON FUNCTION public.document_company_access(text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.document_company_access(text) TO authenticated;
CREATE POLICY company_documents_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='company-documents' AND public.document_company_access(name));
CREATE POLICY company_documents_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='company-documents' AND public.document_company_access(name));
CREATE POLICY company_documents_delete ON storage.objects FOR DELETE TO authenticated USING(bucket_id='company-documents' AND public.document_company_access(name) AND NOT EXISTS(SELECT 1 FROM public.signature_dossiers d WHERE d.signed_path=name OR d.document_path=name));
CREATE FUNCTION public.block_signed_document_delete() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF EXISTS(SELECT 1 FROM public.signature_dossiers d WHERE d.document_path=OLD.name OR d.signed_path=OLD.name) THEN RAISE EXCEPTION 'Document locked in signature dossier'; END IF; RETURN OLD; END $$;
CREATE TRIGGER block_signed_document_delete BEFORE DELETE ON storage.objects FOR EACH ROW EXECUTE FUNCTION public.block_signed_document_delete();
;
