-- Socle LENK OS, migration 20261113103218 (0004_operational_contracts_invoice_totals_stock_ledger), copiée depuis l'historique de la base BTP.
ALTER TABLE public.invoices ADD COLUMN issue_date date, ADD COLUMN vat_amount numeric NOT NULL DEFAULT 0, ADD COLUMN total_ttc numeric NOT NULL DEFAULT 0, ADD COLUMN payable_ttc numeric NOT NULL DEFAULT 0;
ALTER TABLE public.quotes ADD COLUMN source_id uuid, ADD COLUMN version integer NOT NULL DEFAULT 1;
ALTER TABLE public.employees ADD COLUMN pay_mode text NOT NULL DEFAULT 'hourly' CHECK (pay_mode IN ('hourly','daily')), ADD COLUMN pay_rate numeric NOT NULL DEFAULT 0 CHECK(pay_rate >= 0), ADD COLUMN employer_rate numeric NOT NULL DEFAULT 0 CHECK(employer_rate >= 0), ADD COLUMN user_id uuid;
ALTER TABLE public.timesheets ADD COLUMN employee_id uuid, ADD COLUMN hours numeric NOT NULL DEFAULT 0 CHECK(hours >= 0), ADD COLUMN days numeric NOT NULL DEFAULT 0 CHECK(days >= 0), ADD COLUMN payment_status text NOT NULL DEFAULT 'pending' CHECK(payment_status IN ('pending','paid')), ADD CONSTRAINT timesheet_employee_company FOREIGN KEY(company_id,employee_id) REFERENCES public.employees(company_id,id);
ALTER TABLE public.stock_movements ADD COLUMN inventory_id uuid, ADD COLUMN movement_key uuid, ADD CONSTRAINT stock_inventory_company FOREIGN KEY(company_id,inventory_id) REFERENCES public.inventory(company_id,id), ADD CONSTRAINT stock_movement_idempotency UNIQUE(company_id,movement_key);
CREATE FUNCTION public.record_stock_movement(_company uuid,_inventory uuid,_project uuid,_quantity numeric,_key uuid,_notes text) RETURNS public.stock_movements LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE item public.inventory; existing public.stock_movements; result public.stock_movements;
BEGIN
 IF NOT public.can_access_company(_company,'inventory') OR NOT public.can_access_company(_company,'stock_movements') THEN RAISE EXCEPTION 'Accès au stock refusé' USING ERRCODE='42501'; END IF;
 SELECT * INTO item FROM public.inventory WHERE company_id=_company AND id=_inventory FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Article introuvable'; END IF;
 SELECT * INTO existing FROM public.stock_movements WHERE company_id=_company AND movement_key=_key;
 IF FOUND THEN IF existing.inventory_id IS DISTINCT FROM _inventory OR existing.quantity IS DISTINCT FROM _quantity OR existing.project_id IS DISTINCT FROM _project THEN RAISE EXCEPTION 'Clé déjà utilisée pour un autre mouvement'; END IF; RETURN existing; END IF;
 IF _quantity=0 OR item.quantity+_quantity<0 THEN RAISE EXCEPTION 'Quantité invalide ou stock insuffisant'; END IF;
 INSERT INTO public.stock_movements(company_id,inventory_id,project_id,name,quantity,movement_key,notes,category) VALUES(_company,_inventory,_project,item.name,_quantity,_key,coalesce(_notes,''),CASE WHEN _quantity>0 THEN 'Réception' ELSE 'Consommation' END) RETURNING * INTO result;
 UPDATE public.inventory SET quantity=quantity+_quantity WHERE company_id=_company AND id=_inventory;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.record_stock_movement(uuid,uuid,uuid,numeric,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_stock_movement(uuid,uuid,uuid,numeric,uuid,text) TO authenticated;
CREATE FUNCTION public.protect_stock_ledger() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN RAISE EXCEPTION 'Mouvement immuable : enregistrer un mouvement inverse'; END $$;
CREATE TRIGGER stock_ledger_immutable BEFORE UPDATE OR DELETE ON public.stock_movements FOR EACH ROW EXECUTE FUNCTION public.protect_stock_ledger();
REVOKE ALL ON FUNCTION public.protect_stock_ledger() FROM PUBLIC;
COMMENT ON COLUMN public.employees.user_id IS 'Optional authenticated identity; assignment alone grants no permission.';
COMMENT ON COLUMN public.invoices.total_ttc IS 'Gross TTC before retention and prorata; not evidence of Factur-X certification.';
;
