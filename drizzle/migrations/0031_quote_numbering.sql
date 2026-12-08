-- Numérotation réelle des devis et avenants : attribuée dès que le document quitte le statut Brouillon.
CREATE OR REPLACE FUNCTION public.assign_quote_number() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE prefix text; seq integer;
BEGIN
  IF NEW.status <> 'Brouillon' AND (NEW.number LIKE 'BROUILLON-%' OR NEW.number LIKE 'AVN-%' AND NEW.number !~ '^AVN-[0-9]{4}-[0-9]{6}$') THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.company_id::text,1));
    prefix := CASE WHEN NEW.kind='Avenant' THEN 'AVN-' ELSE 'DEV-' END || to_char(CURRENT_DATE,'YYYY') || '-';
    SELECT coalesce(max(substring(number FROM length(prefix)+1)::integer),0)+1 INTO seq FROM public.quotes
      WHERE company_id=NEW.company_id AND number LIKE prefix||'%' AND substring(number FROM length(prefix)+1) ~ '^[0-9]{6}$';
    NEW.number := prefix || lpad(seq::text,6,'0');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS a_quote_number ON public.quotes;
CREATE TRIGGER a_quote_number BEFORE INSERT OR UPDATE ON public.quotes FOR EACH ROW EXECUTE FUNCTION public.assign_quote_number();

-- Rattrapage unique : documents déjà sortis du brouillon avec un numéro provisoire.
ALTER TABLE public.quotes DISABLE TRIGGER signed_quote_guard;
UPDATE public.quotes SET number = number WHERE status <> 'Brouillon' AND (number LIKE 'BROUILLON-%' OR number LIKE 'AVN-%' AND number !~ '^AVN-[0-9]{4}-[0-9]{6}$');
ALTER TABLE public.quotes ENABLE TRIGGER signed_quote_guard;
