-- Appliquée via MCP. Un seul lien privé par client : liste ses chantiers, chacun avec ses photos partagées et ses factures visibles.
-- Un chantier reste visible jusqu'à sa date de fin + 7 jours (sans date de fin : tant que le lien n'est pas révoqué).
CREATE TABLE public.client_space_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, client_id) REFERENCES public.clients(company_id, id) ON DELETE CASCADE
);
CREATE INDEX client_space_links_company_idx ON public.client_space_links(company_id, client_id);
GRANT SELECT, INSERT, UPDATE ON public.client_space_links TO authenticated;
GRANT ALL ON public.client_space_links TO service_role;
ALTER TABLE public.client_space_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY space_links_owner ON public.client_space_links FOR ALL TO authenticated USING (public.is_company_owner(company_id)) WITH CHECK (public.is_company_owner(company_id));

CREATE OR REPLACE FUNCTION public.read_client_space(_hash text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE access public.client_space_links; result jsonb;
BEGIN
  SELECT * INTO access FROM public.client_space_links WHERE token_hash=_hash AND revoked_at IS NULL;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT jsonb_build_object(
    'company', jsonb_build_object('name',c.name,'email',c.email,'phone',c.phone),
    'projects', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'project', jsonb_build_object('id',p.id,'name',p.name,'address',p.address,'progress',p.progress,'status',p.status),
      'photos', coalesce((SELECT jsonb_agg(jsonb_build_object('id',sp.id,'path',sp.storage_path,'caption',sp.note,'date',sp.taken_at,'bucket','site-photos') ORDER BY sp.taken_at DESC) FROM public.site_photos sp WHERE sp.company_id=p.company_id AND sp.project_id=p.id AND sp.shared AND sp.storage_path LIKE p.company_id::text || '/%'),'[]'::jsonb)
        || coalesce((SELECT jsonb_agg(jsonb_build_object('id',ph.id,'path',ph.object_path,'caption',ph.caption,'date',ph.created_at,'bucket','company-documents')) FROM public.site_log_photos ph WHERE ph.company_id=p.company_id AND ph.project_id=p.id AND ph.shared AND public.company_document_path_matches(p.company_id,ph.object_path)),'[]'::jsonb),
      'invoices', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'number',i.number,'name',i.name,'issueDate',i.issue_date,'dueDate',i.due_date,'totalHT',i.total_ht,'vat',i.vat_amount,'totalTTC',i.total_ttc,'payableTTC',i.payable_ttc,'remainingTTC',greatest(0,i.payable_ttc-coalesce((SELECT sum(r.amount_ttc) FROM public.invoice_receipts r WHERE r.company_id=p.company_id AND r.invoice_id=i.id),0)),'paymentUrl',i.portal_payment_url)) FROM public.invoices i WHERE i.company_id=p.company_id AND i.project_id=p.id AND i.client_id=p.client_id AND i.issue_date IS NOT NULL AND i.portal_visible AND i.status NOT IN ('Annulée','Annulé','Brouillon')),'[]'::jsonb)
    ) ORDER BY p.start_date DESC NULLS LAST, p.created_at DESC)
    FROM public.projects p WHERE p.company_id=access.company_id AND p.client_id=access.client_id AND (p.end_date IS NULL OR p.end_date + 7 >= current_date)),'[]'::jsonb)
  ) INTO result FROM public.companies c WHERE c.id=access.company_id;
  IF jsonb_array_length(result->'projects')=0 THEN RETURN NULL; END IF;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.read_client_space(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_client_space(text) TO anon, authenticated, service_role;
