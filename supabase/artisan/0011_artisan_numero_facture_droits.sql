-- Artisans 0011 : les déclencheurs qui numérotent les factures s'exécutent avec les droits du propriétaire.
-- Sans cela, art_next_invoice_number (non exécutable par authenticated / service_role) faisait échouer
-- toute facture : commande passée « Payé » (à la main ou par le webhook Stripe) et facture libre émise.
-- Constaté le 11/12/2026 sur un paiement Stripe test (« permission denied for function art_next_invoice_number »).
alter function public.art_order_defaults() security definer;
alter function public.art_document_defaults() security definer;
