-- Socle LENK OS, migration 20261113103318 (0014_site_photo_storage_access), copiée depuis l'historique de la base BTP.
CREATE OR REPLACE FUNCTION public.site_photo_access(_path text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.projects p WHERE public.company_document_path_matches(p.company_id,_path) AND split_part(_path,'/',2)='site-photos' AND split_part(_path,'/',3)=p.id::text AND public.can_access_company(p.company_id,'site_logs')) $$;
REVOKE ALL ON FUNCTION public.site_photo_access(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.site_photo_access(text) TO authenticated,service_role;
CREATE POLICY site_photos_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='company-documents' AND public.site_photo_access(name));
CREATE POLICY site_photos_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='company-documents' AND public.site_photo_access(name));
CREATE POLICY site_photos_delete ON storage.objects FOR DELETE TO authenticated USING(bucket_id='company-documents' AND public.site_photo_access(name) AND NOT public.company_document_locked(name));
;
