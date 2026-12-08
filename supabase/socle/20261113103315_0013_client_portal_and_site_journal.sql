-- Socle LENK OS, migration 20261113103315 (0013_client_portal_and_site_journal), copiée depuis l'historique de la base BTP.
CREATE TABLE public.client_portal_links (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid NOT NULL REFERENCES public.companies(id),project_id uuid NOT NULL,token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[a-f0-9]{64}$'),expires_at timestamptz NOT NULL,revoked_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),FOREIGN KEY(project_id,company_id) REFERENCES public.projects(id,company_id));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.client_portal_links TO authenticated;
GRANT ALL ON public.client_portal_links TO service_role;
ALTER TABLE public.client_portal_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY portal_links_owner ON public.client_portal_links FOR ALL TO authenticated USING(public.is_company_owner(company_id)) WITH CHECK(public.is_company_owner(company_id));
CREATE TABLE public.site_log_photos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),company_id uuid NOT NULL REFERENCES public.companies(id),project_id uuid NOT NULL,site_log_id uuid NOT NULL,object_path text NOT NULL,caption text NOT NULL DEFAULT '',shared boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now(),FOREIGN KEY(project_id,company_id) REFERENCES public.projects(id,company_id),FOREIGN KEY(site_log_id,company_id) REFERENCES public.site_logs(id,company_id),CHECK(public.company_document_path_matches(company_id,object_path)),CHECK(split_part(object_path,'/',2)='site-photos'));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.site_log_photos TO authenticated;
GRANT ALL ON public.site_log_photos TO service_role;
ALTER TABLE public.site_log_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY journal_photos_access ON public.site_log_photos FOR ALL TO authenticated USING(public.can_access_company(company_id,'site_logs')) WITH CHECK(public.can_access_company(company_id,'site_logs'));
ALTER TABLE public.site_logs ADD COLUMN report_source text NOT NULL DEFAULT 'manual';
ALTER TABLE public.invoices ADD COLUMN portal_visible boolean NOT NULL DEFAULT false;
ALTER TABLE public.invoices ADD COLUMN portal_payment_url text NOT NULL DEFAULT '';
CREATE FUNCTION public.read_client_portal(_hash text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$ DECLARE access public.client_portal_links; result jsonb; BEGIN
 SELECT * INTO access FROM public.client_portal_links WHERE token_hash=_hash AND revoked_at IS NULL AND expires_at>now();
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT jsonb_build_object('company',jsonb_build_object('name',c.name,'email',c.email,'phone',c.phone),'project',jsonb_build_object('id',p.id,'name',p.name,'address',p.address,'progress',p.progress,'status',p.status),'photos',coalesce((SELECT jsonb_agg(jsonb_build_object('id',ph.id,'path',ph.object_path,'caption',ph.caption,'date',ph.created_at)) FROM public.site_log_photos ph WHERE ph.company_id=access.company_id AND ph.project_id=access.project_id AND ph.shared AND public.company_document_path_matches(access.company_id,ph.object_path)),'[]'::jsonb),'invoices',coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'number',i.number,'name',i.name,'issueDate',i.issue_date,'dueDate',i.due_date,'totalHT',i.total_ht,'vat',i.vat_amount,'totalTTC',i.total_ttc,'payableTTC',i.payable_ttc,'remainingTTC',greatest(0,i.payable_ttc-coalesce((SELECT sum(r.amount_ttc) FROM public.invoice_receipts r WHERE r.company_id=access.company_id AND r.invoice_id=i.id),0)),'paymentUrl',i.portal_payment_url)) FROM public.invoices i WHERE i.company_id=access.company_id AND i.project_id=access.project_id AND i.client_id=p.client_id AND i.issue_date IS NOT NULL AND i.portal_visible AND i.status NOT IN ('Annulée','Annulé','Brouillon')),'[]'::jsonb)) INTO result FROM public.projects p JOIN public.companies c ON c.id=p.company_id WHERE p.company_id=access.company_id AND p.id=access.project_id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.read_client_portal(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_client_portal(text) TO anon,authenticated,service_role;
COMMENT ON FUNCTION public.read_client_portal(text) IS 'Capability lookup: unguessable SHA-256 token hash, expiration, revocation, narrow project-scoped projection, only explicitly shared media and issued invoices for project client.';
CREATE FUNCTION public.configure_portal_invoice(_company uuid,_invoice uuid,_visible boolean,_url text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NOT public.is_company_owner(_company) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE='42501'; END IF;
 IF _url<>'' AND (_url !~ '^https://' OR _url ~ '[[:space:]]') THEN RAISE EXCEPTION 'Lien HTTPS requis'; END IF;
 UPDATE public.invoices SET portal_visible=_visible,portal_payment_url=_url WHERE company_id=_company AND id=_invoice AND issue_date IS NOT NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Facture émise introuvable'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.configure_portal_invoice(uuid,uuid,boolean,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.configure_portal_invoice(uuid,uuid,boolean,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.guard_issued_invoice() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF OLD.issue_date IS NOT NULL AND TG_OP='DELETE' THEN RAISE EXCEPTION 'Facture émise immuable : créer un avoir ou une nouvelle facture'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF OLD.issue_date IS NOT NULL AND (to_jsonb(NEW)-'portal_visible'-'portal_payment_url') IS DISTINCT FROM (to_jsonb(OLD)-'portal_visible'-'portal_payment_url') THEN RAISE EXCEPTION 'Facture émise immuable : créer un avoir ou une nouvelle facture'; END IF;
 IF OLD.issue_date IS NOT NULL AND (NEW.portal_visible IS DISTINCT FROM OLD.portal_visible OR NEW.portal_payment_url IS DISTINCT FROM OLD.portal_payment_url) AND NOT public.is_company_owner(OLD.company_id) THEN RAISE EXCEPTION 'Partage réservé au dirigeant' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
;
