-- Espace de stockage « company-documents » : présent dans la base BTP mais créé hors migration. Ajouté pour LENK Immo.
insert into storage.buckets (id, name, public) values ('company-documents', 'company-documents', false) on conflict (id) do nothing;
