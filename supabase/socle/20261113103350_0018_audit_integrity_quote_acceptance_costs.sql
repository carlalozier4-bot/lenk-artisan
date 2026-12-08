-- Socle LENK OS, migration 20261113103350 (0018_audit_integrity_quote_acceptance_costs), copiée depuis l'historique de la base BTP.
ALTER TABLE public.projects ADD CONSTRAINT projects_status_check CHECK (status IN ('Étude','Planifié','En cours','Suspendu','Réceptionné','Clôturé')) NOT VALID;
ALTER TABLE public.invoices ADD CONSTRAINT invoices_status_check CHECK (status IN ('Brouillon','Émise','Partiellement payée','Payée','En retard','Annulée')) NOT VALID;
ALTER TABLE public.invoices ADD CONSTRAINT invoices_tva_rate_check CHECK (tva_rate IN (0,5.5,10,20)) NOT VALID;
ALTER TABLE public.quotes ADD CONSTRAINT quotes_status_check CHECK (status IN ('Brouillon','Envoyé','Signé','Refusé')) NOT VALID;
ALTER TABLE public.projects VALIDATE CONSTRAINT projects_status_check;
ALTER TABLE public.invoices VALIDATE CONSTRAINT invoices_status_check;
ALTER TABLE public.invoices VALIDATE CONSTRAINT invoices_tva_rate_check;
ALTER TABLE public.quotes VALIDATE CONSTRAINT quotes_status_check;
ALTER TABLE public.projects ADD COLUMN accepted_quote_id uuid, ADD COLUMN budget_accepted_at timestamptz;
ALTER TABLE public.projects ADD CONSTRAINT projects_accepted_quote_company_fkey FOREIGN KEY (company_id,accepted_quote_id) REFERENCES public.quotes(company_id,id);
CREATE OR REPLACE FUNCTION public.guard_signed_quote() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'Signé' THEN RAISE EXCEPTION 'Devis signé immuable : créer une nouvelle version'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'Signé' AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'Devis signé immuable : créer une nouvelle version';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER signed_quote_guard BEFORE UPDATE OR DELETE ON public.quotes FOR EACH ROW EXECUTE FUNCTION public.guard_signed_quote();
CREATE OR REPLACE FUNCTION public.initialize_accepted_quote_budget() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'Signé' AND NEW.project_id IS NOT NULL THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'Signé' THEN
      PERFORM 1 FROM public.projects WHERE company_id=NEW.company_id AND id=NEW.project_id FOR UPDATE;
      UPDATE public.projects SET budget_ht=NEW.total_ht,accepted_quote_id=NEW.id,budget_accepted_at=now()
        WHERE company_id=NEW.company_id AND id=NEW.project_id AND accepted_quote_id IS NULL;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER accepted_quote_budget AFTER INSERT OR UPDATE ON public.quotes FOR EACH ROW EXECUTE FUNCTION public.initialize_accepted_quote_budget();
ALTER TABLE public.timesheets ADD COLUMN cost_pay_mode text, ADD COLUMN cost_pay_rate numeric, ADD COLUMN cost_employer_rate numeric;
UPDATE public.timesheets t SET cost_pay_mode=e.pay_mode,cost_pay_rate=e.pay_rate,cost_employer_rate=e.employer_rate FROM public.employees e WHERE e.id=t.employee_id AND e.company_id=t.company_id;
CREATE OR REPLACE FUNCTION public.snapshot_timesheet_contract() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE contract public.employees;
BEGIN
  IF TG_OP='UPDATE' AND NEW.employee_id IS NOT DISTINCT FROM OLD.employee_id AND NEW.company_id IS NOT DISTINCT FROM OLD.company_id THEN
    NEW.cost_pay_mode=OLD.cost_pay_mode; NEW.cost_pay_rate=OLD.cost_pay_rate; NEW.cost_employer_rate=OLD.cost_employer_rate;
    RETURN NEW;
  END IF;
  SELECT * INTO contract FROM public.employees WHERE id=NEW.employee_id AND company_id=NEW.company_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Contrat salarié introuvable dans cette entreprise'; END IF;
  NEW.cost_pay_mode=contract.pay_mode; NEW.cost_pay_rate=contract.pay_rate; NEW.cost_employer_rate=contract.employer_rate;
  RETURN NEW;
END $$;
CREATE TRIGGER timesheet_contract_snapshot BEFORE INSERT OR UPDATE ON public.timesheets FOR EACH ROW EXECUTE FUNCTION public.snapshot_timesheet_contract();
ALTER TABLE public.expenses ADD COLUMN timesheet_id uuid;
ALTER TABLE public.expenses ADD CONSTRAINT expenses_timesheet_company_fkey FOREIGN KEY(company_id,timesheet_id) REFERENCES public.timesheets(company_id,id);
CREATE OR REPLACE FUNCTION public.validate_expense_timesheet() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF NEW.timesheet_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.timesheets t WHERE t.company_id=NEW.company_id AND t.id=NEW.timesheet_id AND t.project_id IS NOT DISTINCT FROM NEW.project_id) THEN RAISE EXCEPTION 'La dépense et le pointage doivent appartenir au même chantier'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER expense_timesheet_scope BEFORE INSERT OR UPDATE ON public.expenses FOR EACH ROW EXECUTE FUNCTION public.validate_expense_timesheet();
CREATE VIEW public.project_disbursements WITH (security_invoker=true) AS
SELECT p.company_id,p.id AS project_id,p.name,p.budget_ht,p.planned_cost,
  COALESCE(x.expense_ht,0) AS expense_ht,COALESCE(t.labour_ht,0) AS labour_ht,COALESCE(t.pending_labour_ht,0) AS pending_labour_ht,
  COALESCE(x.expense_ht,0)+COALESCE(t.labour_ht,0) AS debourse_sec_ht,
  p.budget_ht-COALESCE(x.expense_ht,0)-COALESCE(t.labour_ht,0) AS remaining_budget_ht
FROM public.projects p
LEFT JOIN LATERAL (SELECT sum(e.amount_ht) AS expense_ht FROM public.expenses e WHERE e.company_id=p.company_id AND e.project_id=p.id AND e.timesheet_id IS NULL) x ON true
LEFT JOIN LATERAL (SELECT round(sum((CASE WHEN s.cost_pay_mode='daily' THEN s.days ELSE s.hours END)*s.cost_employer_rate),2) AS labour_ht,
 round(sum(CASE WHEN s.payment_status='paid' THEN 0 ELSE (CASE WHEN s.cost_pay_mode='daily' THEN s.days ELSE s.hours END)*s.cost_employer_rate END),2) AS pending_labour_ht
 FROM public.timesheets s WHERE s.company_id=p.company_id AND s.project_id=p.id) t ON true;
REVOKE ALL ON public.project_disbursements FROM anon;
GRANT SELECT ON public.project_disbursements TO authenticated,service_role;
COMMENT ON VIEW public.project_disbursements IS 'Recorded expenses (materials, interim, subcontracting, equipment rentals) plus accrued snapshotted timesheet costs. Linked payroll expenses excluded to avoid duplicates. Operational equipment acquisitions and subcontractor directories are not cost events.';
;
