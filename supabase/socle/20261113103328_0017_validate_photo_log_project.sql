-- Socle LENK OS, migration 20261113103328 (0017_validate_photo_log_project), copiée depuis l'historique de la base BTP.
CREATE FUNCTION public.validate_site_photo_project() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF NOT EXISTS(SELECT 1 FROM public.site_logs l WHERE l.id=NEW.site_log_id AND l.company_id=NEW.company_id AND l.project_id=NEW.project_id) THEN RAISE EXCEPTION 'Photo et rapport doivent appartenir au même chantier' USING ERRCODE='23514'; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.validate_site_photo_project() FROM PUBLIC;
CREATE TRIGGER photo_log_project BEFORE INSERT OR UPDATE ON public.site_log_photos FOR EACH ROW EXECUTE FUNCTION public.validate_site_photo_project();
;
