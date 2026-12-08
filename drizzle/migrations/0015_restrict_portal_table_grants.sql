REVOKE ALL ON public.client_portal_links,public.site_log_photos FROM anon;
REVOKE TRUNCATE,REFERENCES,TRIGGER ON public.client_portal_links,public.site_log_photos FROM authenticated;