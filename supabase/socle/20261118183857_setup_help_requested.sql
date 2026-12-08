-- Socle LENK OS, migration 20261118183857 (setup_help_requested), copiée depuis l'historique de la base BTP.
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS setup_help_requested_at timestamptz;
COMMENT ON COLUMN public.companies.setup_help_requested_at IS 'Date du paiement d''une offre incluant l''aide au paramétrage en visio ; sert à relancer le client pour le rendez-vous.';
;
