-- Logo de l'entreprise (redimensionné côté navigateur), affiché en tête des devis et factures.
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS logo_data text;
ALTER TABLE public.companies ADD CONSTRAINT companies_logo_data_check CHECK (logo_data IS NULL OR (length(logo_data) <= 200000 AND logo_data ~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$'));
