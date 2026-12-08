-- Appliquée via MCP. Dernier récapitulatif quotidien de photos envoyé au client pour ce chantier.
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS photos_digest_at timestamptz;
