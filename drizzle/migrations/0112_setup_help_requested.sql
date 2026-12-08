-- Offre Accompagné (ou option « aide au paramétrage ») payée : l'équipe doit prendre contact pour programmer le rendez-vous d'installation.
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS setup_help_requested_at timestamptz;
COMMENT ON COLUMN public.companies.setup_help_requested_at IS 'Date du paiement d''une offre incluant l''aide au paramétrage en visio ; sert à relancer le client pour le rendez-vous.';
