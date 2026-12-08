-- Appliquée via MCP. Option VIP payante par chantier : lien de paiement de l'artisan, confirmation manuelle du paiement.
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS vip_required boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS vip_payment_url text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS vip_paid_at timestamptz;
