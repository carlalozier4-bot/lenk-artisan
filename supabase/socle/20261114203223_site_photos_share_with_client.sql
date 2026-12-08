-- Socle LENK OS, migration 20261114203223 (site_photos_share_with_client), copiée depuis l'historique de la base BTP.
alter table public.site_photos add column shared boolean not null default false, add column shared_at timestamptz;
grant update (shared, shared_at) on public.site_photos to service_role;

create or replace function public.site_photos_immutable() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'shared' - 'shared_at') is not distinct from (to_jsonb(old) - 'shared' - 'shared_at') then
    return new;
  end if;
  raise exception 'Une photo de chantier ne peut ni être modifiée ni supprimée (seul son partage avec le client peut changer).';
end $$;

create or replace function public.read_client_portal(_hash text)
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$ declare access public.client_portal_links; result jsonb; begin
 select * into access from public.client_portal_links where token_hash=_hash and revoked_at is null and expires_at>now();
 if not found then return null; end if;
 select jsonb_build_object('company',jsonb_build_object('name',c.name,'email',c.email,'phone',c.phone),'project',jsonb_build_object('id',p.id,'name',p.name,'address',p.address,'progress',p.progress,'status',p.status),
 'photos',
   coalesce((select jsonb_agg(jsonb_build_object('id',ph.id,'path',ph.object_path,'caption',ph.caption,'date',ph.created_at,'bucket','company-documents')) from public.site_log_photos ph where ph.company_id=access.company_id and ph.project_id=access.project_id and ph.shared and public.company_document_path_matches(access.company_id,ph.object_path)),'[]'::jsonb)
   || coalesce((select jsonb_agg(jsonb_build_object('id',sp.id,'path',sp.storage_path,'caption',sp.note,'date',sp.taken_at,'bucket','site-photos') order by sp.taken_at desc) from public.site_photos sp where sp.company_id=access.company_id and sp.project_id=access.project_id and sp.shared and sp.storage_path like access.company_id::text || '/%'),'[]'::jsonb),
 'invoices',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'number',i.number,'name',i.name,'issueDate',i.issue_date,'dueDate',i.due_date,'totalHT',i.total_ht,'vat',i.vat_amount,'totalTTC',i.total_ttc,'payableTTC',i.payable_ttc,'remainingTTC',greatest(0,i.payable_ttc-coalesce((select sum(r.amount_ttc) from public.invoice_receipts r where r.company_id=access.company_id and r.invoice_id=i.id),0)),'paymentUrl',i.portal_payment_url)) from public.invoices i where i.company_id=access.company_id and i.project_id=access.project_id and i.client_id=p.client_id and i.issue_date is not null and i.portal_visible and i.status not in ('Annulée','Annulé','Brouillon')),'[]'::jsonb)) into result from public.projects p join public.companies c on c.id=p.company_id where p.company_id=access.company_id and p.id=access.project_id and p.client_id=access.client_id;
 return result;
end $function$;
;
