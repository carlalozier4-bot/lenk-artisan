-- Appliquée via MCP : fichier d'origine conservé et refus d'une facture reçue.
ALTER TABLE public.einvoice_received
  ADD COLUMN IF NOT EXISTS document_path text,
  ADD COLUMN IF NOT EXISTS document_name text,
  ADD COLUMN IF NOT EXISTS refused_at timestamptz,
  ADD COLUMN IF NOT EXISTS refused_reason text;
