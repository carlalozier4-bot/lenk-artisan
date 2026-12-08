-- Socle LENK OS, migration 20261116133232 (projects_photos_digest_at), copiée depuis l'historique de la base BTP.
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS photos_digest_at timestamptz;
COMMENT ON COLUMN public.projects.photos_digest_at IS 'Dernier récapitulatif quotidien de photos envoyé au client pour ce chantier.';
;
