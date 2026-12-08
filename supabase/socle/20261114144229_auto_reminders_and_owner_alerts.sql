-- Socle LENK OS, migration 20261114144229 (auto_reminders_and_owner_alerts), copiée depuis l'historique de la base BTP.
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS auto_reminders boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.invoice_reminder_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  level text NOT NULL,
  channel text NOT NULL DEFAULT 'email',
  automatic boolean NOT NULL DEFAULT true,
  sent_at timestamptz NOT NULL DEFAULT now(),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (invoice_id, level)
);
ALTER TABLE public.invoice_reminder_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS invoice_reminder_log_select ON public.invoice_reminder_log;
CREATE POLICY invoice_reminder_log_select ON public.invoice_reminder_log FOR SELECT TO authenticated USING (public.can_access_company(company_id,'invoices'));

CREATE TABLE IF NOT EXISTS public.owner_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  kind text NOT NULL,
  ref_id uuid NOT NULL,
  level text NOT NULL DEFAULT '',
  title text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  emailed_at timestamptz,
  resolved_at timestamptz,
  UNIQUE (kind, ref_id, level)
);
ALTER TABLE public.owner_alerts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_alerts_select ON public.owner_alerts;
CREATE POLICY owner_alerts_select ON public.owner_alerts FOR SELECT TO authenticated USING (public.can_access_company(company_id,'invoices'));
DROP POLICY IF EXISTS owner_alerts_update ON public.owner_alerts;
CREATE POLICY owner_alerts_update ON public.owner_alerts FOR UPDATE TO authenticated USING (public.can_access_company(company_id,'invoices')) WITH CHECK (public.can_access_company(company_id,'invoices'));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoice_reminder_log, public.owner_alerts TO service_role;
GRANT SELECT ON public.invoice_reminder_log TO authenticated;
GRANT SELECT, UPDATE ON public.owner_alerts TO authenticated;
;
