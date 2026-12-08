-- Socle LENK OS, migration 20261116191813 (einvoice_consent_update_only_lock), copiée depuis l'historique de la base BTP.
DROP TRIGGER IF EXISTS einvoice_consents_no_change ON public.einvoice_consents;
CREATE TRIGGER einvoice_consents_no_change BEFORE UPDATE ON public.einvoice_consents FOR EACH ROW EXECUTE FUNCTION public.einvoice_consents_immutable();
;
