-- Envoi des devis, signature électronique avec preuve, relances à 30 jours, ajout automatique au planning.
ALTER TABLE public.quotes
  ADD COLUMN IF NOT EXISTS sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS sent_channel text,
  ADD COLUMN IF NOT EXISTS sign_token_hash text,
  ADD COLUMN IF NOT EXISTS sign_token_expires timestamptz,
  ADD COLUMN IF NOT EXISTS signed_at timestamptz,
  ADD COLUMN IF NOT EXISTS signature_proof jsonb,
  ADD COLUMN IF NOT EXISTS reminder_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS reminder_count integer NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX IF NOT EXISTS quotes_sign_token_hash_idx ON public.quotes(sign_token_hash) WHERE sign_token_hash IS NOT NULL;
ALTER TABLE public.quotes DROP CONSTRAINT IF EXISTS quotes_sent_channel_check;
ALTER TABLE public.quotes ADD CONSTRAINT quotes_sent_channel_check CHECK (sent_channel IS NULL OR sent_channel IN ('email','whatsapp','sms'));

-- Codes de vérification (accessibles uniquement côté serveur : aucune politique RLS).
CREATE TABLE IF NOT EXISTS public.quote_signature_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  quote_id uuid NOT NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.quote_signature_codes ENABLE ROW LEVEL SECURITY;

-- Journal d'événements du devis (envoi, relance, ouverture, signature), lisible par l'entreprise.
CREATE TABLE IF NOT EXISTS public.quote_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  quote_id uuid NOT NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  event text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.quote_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS quote_events_select ON public.quote_events;
CREATE POLICY quote_events_select ON public.quote_events FOR SELECT TO authenticated USING (public.can_access_company(company_id,'quotes'));

-- Signature d'un devis : le chantier entre au planning (créé s'il n'existe pas, sinon passé en « Planifié »).
CREATE OR REPLACE FUNCTION public.plan_signed_quote() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid;
BEGIN
  IF NEW.status = 'Signé' AND NEW.kind = 'Devis' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'Signé') THEN
    IF NEW.project_id IS NULL THEN
      INSERT INTO public.projects(company_id, code, name, client_id, budget_ht, planned_cost, status, progress, notes)
      VALUES (NEW.company_id, 'CHT-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)), NEW.name, NEW.client_id, 0, coalesce(NEW.planned_cost,0), 'Planifié', 0, 'Chantier créé automatiquement à la signature du devis ' || NEW.number || ' : dates à planifier.')
      RETURNING id INTO pid;
      NEW.project_id := pid;
    ELSE
      UPDATE public.projects SET status = 'Planifié' WHERE company_id = NEW.company_id AND id = NEW.project_id AND status = 'Étude';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS b_plan_signed_quote ON public.quotes;
CREATE TRIGGER b_plan_signed_quote BEFORE INSERT OR UPDATE ON public.quotes FOR EACH ROW EXECUTE FUNCTION public.plan_signed_quote();

-- Droits d'accès aux nouvelles tables (sinon « code non créé »).
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quote_signature_codes TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quote_events TO service_role;
GRANT SELECT ON public.quote_events TO authenticated;
