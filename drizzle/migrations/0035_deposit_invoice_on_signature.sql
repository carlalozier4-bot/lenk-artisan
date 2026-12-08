-- À la signature d'un devis : facture d'acompte automatique (brouillon). Taux réglable : companies.deposit_rate (30 % par défaut, 0 = désactivé).
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS deposit_rate numeric NOT NULL DEFAULT 30;
ALTER TABLE public.companies DROP CONSTRAINT IF EXISTS companies_deposit_rate_check;
ALTER TABLE public.companies ADD CONSTRAINT companies_deposit_rate_check CHECK (deposit_rate >= 0 AND deposit_rate <= 100);
-- La fonction create_deposit_invoice() et le déclencheur c_deposit_invoice_on_signature ont été appliqués sur le projet (voir la migration « deposit_invoice_on_signature »).
-- Facture de solde automatique : le déclencheur c_balance_invoice_on_reception (fonction create_balance_invoice) crée un brouillon « Solde »
-- quand un chantier passe en « Réceptionné » : marché signé (devis + avenants) - déjà facturé net d'avoirs. Appliqué sur le projet (migration « auto_balance_invoice_and_backfill_helper »).
