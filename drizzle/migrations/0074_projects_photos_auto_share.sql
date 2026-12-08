-- Appliquée via MCP. Partage automatique des photos d'un chantier dans l'espace client.
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS photos_auto_share boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.projects.photos_auto_share IS 'Si vrai, les photos déposées par les salariés et sous-traitants sont partagées d''office dans l''espace client du chantier.';
