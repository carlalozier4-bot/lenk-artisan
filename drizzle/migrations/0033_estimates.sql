-- Chiffrages de chantier : même table que les devis, type distinct. Un chiffrage se transforme en devis.
ALTER TABLE public.quotes DROP CONSTRAINT IF EXISTS quotes_kind_check;
ALTER TABLE public.quotes ADD CONSTRAINT quotes_kind_check CHECK (kind IN ('Devis','Avenant','Chiffrage'));
ALTER TABLE public.quotes DROP CONSTRAINT IF EXISTS quotes_amendment_parent_check;
ALTER TABLE public.quotes ADD CONSTRAINT quotes_amendment_parent_check CHECK (kind <> 'Avenant' OR parent_quote_id IS NOT NULL);
