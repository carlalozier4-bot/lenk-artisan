-- Socle LENK OS, migration 20261117053302 (einvoice_received_file_refuse), copiée depuis l'historique de la base BTP.
ALTER TABLE public.einvoice_received
  ADD COLUMN IF NOT EXISTS document_path text,
  ADD COLUMN IF NOT EXISTS document_name text,
  ADD COLUMN IF NOT EXISTS refused_at timestamptz,
  ADD COLUMN IF NOT EXISTS refused_reason text;
;
