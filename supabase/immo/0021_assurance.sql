-- Date de fin de l'attestation d'assurance habitation du locataire (alerte 30 jours avant).
alter table public.immo_leases add column if not exists insurance_until date;
