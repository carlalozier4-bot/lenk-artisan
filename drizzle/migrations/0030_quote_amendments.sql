-- Avenants : un avenant est un devis rattaché à un devis de base ; signé, il s'ajoute au budget du chantier.
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'Devis';
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS parent_quote_id uuid;
ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS delay_days integer NOT NULL DEFAULT 0;
ALTER TABLE public.quotes ADD CONSTRAINT quotes_kind_check CHECK (kind IN ('Devis','Avenant'));
ALTER TABLE public.quotes ADD CONSTRAINT quotes_amendment_parent_check CHECK (kind='Devis' OR parent_quote_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS quotes_parent_idx ON public.quotes(company_id, parent_quote_id) WHERE parent_quote_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.initialize_accepted_quote_budget() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'Signé' AND NEW.project_id IS NOT NULL THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'Signé' THEN
      PERFORM 1 FROM public.projects WHERE company_id=NEW.company_id AND id=NEW.project_id FOR UPDATE;
      IF NEW.kind = 'Avenant' THEN
        UPDATE public.projects SET budget_ht=budget_ht+NEW.total_ht
          WHERE company_id=NEW.company_id AND id=NEW.project_id AND accepted_quote_id IS NOT NULL;
      ELSE
        UPDATE public.projects SET budget_ht=NEW.total_ht,accepted_quote_id=NEW.id,budget_accepted_at=now()
          WHERE company_id=NEW.company_id AND id=NEW.project_id AND accepted_quote_id IS NULL;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
