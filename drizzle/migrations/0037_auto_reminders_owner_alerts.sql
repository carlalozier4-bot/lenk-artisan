-- Relances automatiques (factures) + alertes dirigeant. Appliquée via MCP Supabase.
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS auto_reminders boolean NOT NULL DEFAULT true;
CREATE TABLE IF NOT EXISTS public.invoice_reminder_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  level text NOT NULL, channel text NOT NULL DEFAULT 'email', automatic boolean NOT NULL DEFAULT true,
  sent_at timestamptz NOT NULL DEFAULT now(), detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (invoice_id, level));
CREATE TABLE IF NOT EXISTS public.owner_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  kind text NOT NULL, ref_id uuid NOT NULL, level text NOT NULL DEFAULT '',
  title text NOT NULL, message text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  emailed_at timestamptz, resolved_at timestamptz, UNIQUE (kind, ref_id, level));
-- RLS (select via can_access_company(company_id,'invoices'); update des alertes) et GRANTs : voir la migration appliquée.
