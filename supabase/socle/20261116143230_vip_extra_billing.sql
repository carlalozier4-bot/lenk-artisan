-- Socle LENK OS, migration 20261116143230 (vip_extra_billing), copiée depuis l'historique de la base BTP.
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS vip_extra_billed_at timestamptz,
  ADD COLUMN IF NOT EXISTS vip_extra_invoice_id text,
  ADD COLUMN IF NOT EXISTS vip_extra_billing_error text;
;
