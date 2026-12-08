-- Socle LENK OS, migration 20261114135508 (project_steps_auto_progress), copiée depuis l'historique de la base BTP.
CREATE TABLE IF NOT EXISTS public.project_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  quote_id uuid REFERENCES public.quotes(id) ON DELETE SET NULL,
  line_index integer NOT NULL DEFAULT 0,
  name text NOT NULL,
  amount_ht numeric NOT NULL DEFAULT 0,
  done boolean NOT NULL DEFAULT false,
  done_at timestamptz,
  done_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (quote_id, line_index)
);
CREATE INDEX IF NOT EXISTS project_steps_project_idx ON public.project_steps(project_id);
ALTER TABLE public.project_steps ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS project_steps_tenant ON public.project_steps;
CREATE POLICY project_steps_tenant ON public.project_steps FOR ALL TO authenticated USING (public.can_access_company(company_id,'projects')) WITH CHECK (public.can_access_company(company_id,'projects'));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_steps TO authenticated;
GRANT ALL ON public.project_steps TO service_role;

CREATE OR REPLACE FUNCTION public.recompute_project_progress(_project uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE total numeric; fini numeric; n integer;
BEGIN
  SELECT count(*), coalesce(sum(amount_ht),0), coalesce(sum(amount_ht) FILTER (WHERE done),0) INTO n, total, fini FROM public.project_steps WHERE project_id = _project;
  IF n = 0 THEN RETURN; END IF;
  IF total <= 0 THEN SELECT (100.0 * count(*) FILTER (WHERE done) / n) INTO fini FROM public.project_steps WHERE project_id = _project; total := 100; END IF;
  UPDATE public.projects SET progress = round(100 * fini / total) WHERE id = _project;
END $$;
REVOKE ALL ON FUNCTION public.recompute_project_progress(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.project_steps_after() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN PERFORM public.recompute_project_progress(OLD.project_id); RETURN NULL; END IF;
  PERFORM public.recompute_project_progress(NEW.project_id); RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION public.project_steps_before() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.done IS DISTINCT FROM OLD.done THEN
    NEW.done_at := CASE WHEN NEW.done THEN now() ELSE NULL END;
    NEW.done_by := CASE WHEN NEW.done THEN auth.uid() ELSE NULL END;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS a_project_steps_before ON public.project_steps;
CREATE TRIGGER a_project_steps_before BEFORE UPDATE ON public.project_steps FOR EACH ROW EXECUTE FUNCTION public.project_steps_before();
DROP TRIGGER IF EXISTS b_project_steps_after ON public.project_steps;
CREATE TRIGGER b_project_steps_after AFTER INSERT OR UPDATE OF done, amount_ht OR DELETE ON public.project_steps FOR EACH ROW EXECUTE FUNCTION public.project_steps_after();

CREATE OR REPLACE FUNCTION public.make_project_steps(_q public.quotes) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l jsonb; i integer := 0; nm text; amt numeric;
BEGIN
  IF _q.project_id IS NULL OR jsonb_typeof(_q.lines) <> 'array' THEN RETURN; END IF;
  FOR l IN SELECT * FROM jsonb_array_elements(_q.lines) LOOP
    nm := btrim(coalesce(l->>'name',''));
    IF nm <> '' THEN
      amt := round(coalesce((l->>'quantity')::numeric,1) * coalesce((l->>'unitPrice')::numeric,0), 2);
      INSERT INTO public.project_steps(company_id, project_id, quote_id, line_index, name, amount_ht) VALUES (_q.company_id, _q.project_id, _q.id, i, nm, amt) ON CONFLICT (quote_id, line_index) DO NOTHING;
    END IF;
    i := i + 1;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.make_project_steps(public.quotes) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.project_steps_on_signature() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'Signé' AND NEW.kind IN ('Devis','Avenant') AND NEW.project_id IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'Signé') THEN
    PERFORM public.make_project_steps(NEW);
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS d_project_steps_on_signature ON public.quotes;
CREATE TRIGGER d_project_steps_on_signature AFTER INSERT OR UPDATE ON public.quotes FOR EACH ROW EXECUTE FUNCTION public.project_steps_on_signature();

-- Reprise des devis déjà signés (l'avancement saisi à la main est remplacé par celui des étapes).
SELECT public.make_project_steps(q) FROM public.quotes q WHERE q.status = 'Signé' AND q.kind IN ('Devis','Avenant') AND q.project_id IS NOT NULL;
UPDATE public.projects SET progress = 0 WHERE id IN (SELECT DISTINCT project_id FROM public.project_steps);
;
