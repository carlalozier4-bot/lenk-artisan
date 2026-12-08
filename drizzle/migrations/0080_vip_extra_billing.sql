-- Appliquée via MCP. Facturation du supplément VIP (chantier au-delà du quota) : marqueur par chantier, idempotent.
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS vip_extra_billed_at timestamptz,
  ADD COLUMN IF NOT EXISTS vip_extra_invoice_id text,
  ADD COLUMN IF NOT EXISTS vip_extra_billing_error text;
