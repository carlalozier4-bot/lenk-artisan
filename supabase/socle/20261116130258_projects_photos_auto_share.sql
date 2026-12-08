-- Socle LENK OS, migration 20261116130258 (projects_photos_auto_share), copiée depuis l'historique de la base BTP.
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS photos_auto_share boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.projects.photos_auto_share IS 'Si vrai, les photos déposées par les salariés et sous-traitants sont partagées d''office dans l''espace client du chantier.';
;
