-- Socle LENK OS, migration 20261114142641 (project_steps_from_line_steps), copiée depuis l'historique de la base BTP.
CREATE OR REPLACE FUNCTION public.make_project_steps(_q public.quotes) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l jsonb; i integer := 0; k integer; n integer; nm text; amt numeric; part numeric; st text; given numeric;
BEGIN
  IF _q.project_id IS NULL OR jsonb_typeof(_q.lines) <> 'array' THEN RETURN; END IF;
  FOR l IN SELECT * FROM jsonb_array_elements(_q.lines) LOOP
    nm := btrim(coalesce(l->>'name',''));
    IF nm <> '' THEN
      amt := round(coalesce((l->>'quantity')::numeric,1) * coalesce((l->>'unitPrice')::numeric,0), 2);
      IF jsonb_typeof(l->'steps') = 'array' AND jsonb_array_length(l->'steps') > 0 THEN
        n := jsonb_array_length(l->'steps'); part := round(amt / n, 2); given := 0; k := 0;
        FOR st IN SELECT btrim(value) FROM jsonb_array_elements_text(l->'steps') LOOP
          k := k + 1;
          IF st <> '' THEN
            INSERT INTO public.project_steps(company_id, project_id, quote_id, line_index, name, amount_ht)
            VALUES (_q.company_id, _q.project_id, _q.id, i * 100 + k, nm || ' — ' || st, CASE WHEN k = n THEN amt - given ELSE part END)
            ON CONFLICT (quote_id, line_index) DO NOTHING;
          END IF;
          given := given + part;
        END LOOP;
      ELSE
        INSERT INTO public.project_steps(company_id, project_id, quote_id, line_index, name, amount_ht) VALUES (_q.company_id, _q.project_id, _q.id, i * 100, nm, amt) ON CONFLICT (quote_id, line_index) DO NOTHING;
      END IF;
    END IF;
    i := i + 1;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.make_project_steps(public.quotes) FROM PUBLIC, anon, authenticated;
;
