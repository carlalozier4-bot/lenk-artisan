-- Courriers locatifs (congé, avenant, cautionnement, mise en demeure) archivés avec les documents du bail.
alter table public.immo_documents drop constraint if exists immo_documents_kind_check;
alter table public.immo_documents add constraint immo_documents_kind_check
  check (kind in ('quittance','recu','bail_modele','bail_signe','edl_modele','edl_signe','courrier'));
