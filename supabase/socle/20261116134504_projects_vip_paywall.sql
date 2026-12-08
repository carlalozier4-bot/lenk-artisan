-- Socle LENK OS, migration 20261116134504 (projects_vip_paywall), copiée depuis l'historique de la base BTP.
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS vip_required boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS vip_payment_url text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS vip_paid_at timestamptz;
COMMENT ON COLUMN public.projects.vip_required IS 'Accès VIP payant : avancement et photos masqués au client tant que l''option n''est pas réglée.';
COMMENT ON COLUMN public.projects.vip_payment_url IS 'Lien de paiement propre à l''artisan (paiement unique pour la durée du chantier).';
COMMENT ON COLUMN public.projects.vip_paid_at IS 'Date à laquelle l''artisan a confirmé le paiement de l''option VIP.';
;
