-- Socle LENK OS, migration 20261113103203 (0003_harden_company_access_and_grants), copiée depuis l'historique de la base BTP.
DO $$ DECLARE t text; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon',t); EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated',t); EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role',t); EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t); IF t='companies' THEN EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE public.%I TO authenticated',t); ELSIF t='signature_dossiers' THEN EXECUTE format('GRANT SELECT, INSERT ON TABLE public.%I TO authenticated',t); ELSE EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated',t); END IF; END LOOP; END $$;
CREATE OR REPLACE FUNCTION public.is_company_owner(_company uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.companies c WHERE c.id=_company AND c.owner_id=auth.uid()) $$;
REVOKE ALL ON FUNCTION public.is_company_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_company_owner(uuid) TO authenticated;
ALTER POLICY member_self_read ON public.company_members USING(user_id=auth.uid() OR public.is_company_owner(company_id));
ALTER POLICY member_owner_write ON public.company_members USING(public.is_company_owner(company_id)) WITH CHECK(public.is_company_owner(company_id));
ALTER TABLE public.companies ALTER COLUMN subscription_status SET DEFAULT 'trial';
ALTER POLICY companies_owner_insert ON public.companies WITH CHECK(owner_id=auth.uid() AND subscription_status='trial');
COMMENT ON COLUMN public.companies.owner_id IS 'Supabase Auth user UUID. Intentionally no auth.users foreign key: tenant business data must survive account lifecycle changes.';
COMMENT ON COLUMN public.companies.urssaf_rate IS 'Percentage units, e.g. 12.7 means 12.7 percent; UI and calculations must preserve this unit.';
;
