-- Socle LENK OS, migration 20261113103244 (0009_restrict_followup_grants), copiée depuis l'historique de la base BTP.
REVOKE ALL ON public.invoice_receipts,public.fiscal_declarations FROM anon;
REVOKE UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.invoice_receipts FROM authenticated;
GRANT SELECT,INSERT ON public.invoice_receipts TO authenticated;
REVOKE TRUNCATE,REFERENCES,TRIGGER ON public.fiscal_declarations FROM authenticated;
;
