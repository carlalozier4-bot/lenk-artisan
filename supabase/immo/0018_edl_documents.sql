-- États des lieux : modèle prérempli et exemplaire signé archivés avec les autres documents du bail.
alter table public.immo_documents drop constraint if exists immo_documents_kind_check;
alter table public.immo_documents add constraint immo_documents_kind_check
  check (kind in ('quittance','recu','bail_modele','bail_signe','edl_modele','edl_signe'));
alter table public.immo_documents
  add column if not exists inspection_id uuid references public.immo_inspections(id) on delete set null;
create index if not exists immo_documents_inspection_idx on public.immo_documents(inspection_id);
