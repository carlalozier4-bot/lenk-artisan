-- Appliquée via MCP. Comptes clients : le client crée un mot de passe via une invitation du dirigeant et retrouve tous ses chantiers.
CREATE TABLE public.client_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, client_id, user_id),
  FOREIGN KEY (company_id, client_id) REFERENCES public.clients(company_id, id) ON DELETE CASCADE
);
CREATE TABLE public.client_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  client_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, client_id) REFERENCES public.clients(company_id, id) ON DELETE CASCADE
);
ALTER TABLE public.client_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_invites ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.client_accounts TO authenticated;
GRANT SELECT ON public.client_invites TO authenticated;
GRANT ALL ON public.client_accounts, public.client_invites TO service_role;
CREATE POLICY client_accounts_owner_read ON public.client_accounts FOR SELECT TO authenticated USING (public.is_company_owner(company_id) OR user_id = auth.uid());
CREATE POLICY client_invites_owner_read ON public.client_invites FOR SELECT TO authenticated USING (public.is_company_owner(company_id));

-- Contenu d'un espace client (interne) ; les fonctions publiques ci-dessous vérifient l'accès avant de l'appeler.
CREATE OR REPLACE FUNCTION public.client_space_payload(_company uuid, _client uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'company', jsonb_build_object('name',c.name,'email',c.email,'phone',c.phone),
    'projects', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'project', jsonb_build_object('id',p.id,'name',p.name,'address',p.address,'progress',p.progress,'status',p.status),
      'photos', coalesce((SELECT jsonb_agg(jsonb_build_object('id',sp.id,'path',sp.storage_path,'caption',sp.note,'date',sp.taken_at,'bucket','site-photos') ORDER BY sp.taken_at DESC) FROM public.site_photos sp WHERE sp.company_id=p.company_id AND sp.project_id=p.id AND sp.shared AND sp.storage_path LIKE p.company_id::text || '/%'),'[]'::jsonb)
        || coalesce((SELECT jsonb_agg(jsonb_build_object('id',ph.id,'path',ph.object_path,'caption',ph.caption,'date',ph.created_at,'bucket','company-documents')) FROM public.site_log_photos ph WHERE ph.company_id=p.company_id AND ph.project_id=p.id AND ph.shared AND public.company_document_path_matches(p.company_id,ph.object_path)),'[]'::jsonb),
      'invoices', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'number',i.number,'name',i.name,'issueDate',i.issue_date,'dueDate',i.due_date,'totalHT',i.total_ht,'vat',i.vat_amount,'totalTTC',i.total_ttc,'payableTTC',i.payable_ttc,'remainingTTC',greatest(0,i.payable_ttc-coalesce((SELECT sum(r.amount_ttc) FROM public.invoice_receipts r WHERE r.company_id=p.company_id AND r.invoice_id=i.id),0)),'paymentUrl',i.portal_payment_url)) FROM public.invoices i WHERE i.company_id=p.company_id AND i.project_id=p.id AND i.client_id=p.client_id AND i.issue_date IS NOT NULL AND i.portal_visible AND i.status NOT IN ('Annulée','Annulé','Brouillon')),'[]'::jsonb)
    ) ORDER BY p.start_date DESC NULLS LAST, p.created_at DESC)
    FROM public.projects p WHERE p.company_id=_company AND p.client_id=_client AND (p.end_date IS NULL OR p.end_date + 7 >= current_date)),'[]'::jsonb)
  ) INTO result FROM public.companies c WHERE c.id=_company;
  IF result IS NULL OR jsonb_array_length(result->'projects')=0 THEN RETURN NULL; END IF;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.client_space_payload(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.client_space_payload(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.read_client_space(_hash text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE access public.client_space_links;
BEGIN
  SELECT * INTO access FROM public.client_space_links WHERE token_hash=_hash AND revoked_at IS NULL;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN public.client_space_payload(access.company_id, access.client_id);
END $$;

-- Espaces du client connecté (un par entreprise qui l'a invité).
CREATE OR REPLACE FUNCTION public.read_my_client_spaces() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT coalesce(jsonb_agg(public.client_space_payload(a.company_id,a.client_id)) FILTER (WHERE public.client_space_payload(a.company_id,a.client_id) IS NOT NULL),'[]'::jsonb)
  FROM public.client_accounts a WHERE a.user_id=auth.uid()
$$;
REVOKE ALL ON FUNCTION public.read_my_client_spaces() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_my_client_spaces() TO authenticated, service_role;
