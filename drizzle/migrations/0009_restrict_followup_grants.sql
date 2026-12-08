REVOKE ALL ON public.invoice_receipts,public.fiscal_declarations FROM anon;
REVOKE UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.invoice_receipts FROM authenticated;
GRANT SELECT,INSERT ON public.invoice_receipts TO authenticated;
REVOKE TRUNCATE,REFERENCES,TRIGGER ON public.fiscal_declarations FROM authenticated;