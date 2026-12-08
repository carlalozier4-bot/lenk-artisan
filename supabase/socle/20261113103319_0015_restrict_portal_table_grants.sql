-- Socle LENK OS, migration 20261113103319 (0015_restrict_portal_table_grants), copiée depuis l'historique de la base BTP.
REVOKE ALL ON public.client_portal_links,public.site_log_photos FROM anon;
REVOKE TRUNCATE,REFERENCES,TRIGGER ON public.client_portal_links,public.site_log_photos FROM authenticated;
;
