-- Socle LENK OS, migration 20261115112617 (0055_rapprochement_correctif), copiée depuis l'historique de la base BTP.

alter table public.bank_matches
  add column if not exists corrects_id uuid references public.bank_matches(id),
  add column if not exists reason text,
  add column if not exists voided_receipt_id uuid;
create unique index if not exists bank_matches_one_correction on public.bank_matches(corrects_id) where corrects_id is not null;
alter table public.bank_matches drop constraint if exists bank_matches_reason_check;
alter table public.bank_matches add constraint bank_matches_reason_check check (corrects_id is null or (reason is not null and length(btrim(reason))>=10));
alter table public.bank_matches drop constraint if exists bank_matches_receipt_id_fkey;
alter table public.bank_matches add constraint bank_matches_receipt_id_fkey foreign key (receipt_id) references public.invoice_receipts(id) on delete set null;

create or replace function public.validate_bank_match() returns trigger language plpgsql security definer set search_path to 'public' as $function$
DECLARE movement public.bank_transactions; expense public.expenses; invoice public.invoices; used numeric; payable numeric; receipt uuid; existing public.bank_matches; orig public.bank_matches; BEGIN
 SELECT * INTO existing FROM public.bank_matches WHERE company_id=NEW.company_id AND request_key=NEW.request_key;
 IF FOUND THEN IF existing.transaction_id=NEW.transaction_id AND existing.invoice_id IS NOT DISTINCT FROM NEW.invoice_id AND existing.expense_id IS NOT DISTINCT FROM NEW.expense_id AND existing.amount_ttc=NEW.amount_ttc THEN RETURN NULL; ELSE RAISE EXCEPTION 'Clé de rapprochement réutilisée avec des données différentes'; END IF; END IF;
 IF NEW.corrects_id IS NOT NULL THEN
  IF NOT public.can_access_company(NEW.company_id,'invoices') OR NOT public.can_access_company(NEW.company_id,'expenses') THEN RAISE EXCEPTION 'Accès bancaire refusé'; END IF;
  SELECT * INTO orig FROM public.bank_matches WHERE id=NEW.corrects_id AND company_id=NEW.company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rapprochement à corriger introuvable'; END IF;
  IF orig.corrects_id IS NOT NULL THEN RAISE EXCEPTION 'Une correction ne peut pas être corrigée'; END IF;
  IF EXISTS(SELECT 1 FROM public.bank_matches WHERE corrects_id=orig.id) THEN RAISE EXCEPTION 'Rapprochement déjà corrigé'; END IF;
  IF NEW.transaction_id<>orig.transaction_id OR NEW.invoice_id IS DISTINCT FROM orig.invoice_id OR NEW.expense_id IS DISTINCT FROM orig.expense_id OR NEW.amount_ttc<>orig.amount_ttc THEN RAISE EXCEPTION 'La correction doit reprendre le rapprochement corrigé'; END IF;
  IF NEW.reason IS NULL OR length(btrim(NEW.reason))<10 THEN RAISE EXCEPTION 'Motif de correction obligatoire (10 caractères minimum)'; END IF;
  IF orig.receipt_id IS NOT NULL THEN NEW.voided_receipt_id=orig.receipt_id; DELETE FROM public.invoice_receipts WHERE id=orig.receipt_id AND company_id=NEW.company_id; END IF;
  NEW.receipt_id=NULL;
  RETURN NEW;
 END IF;
 SELECT * INTO movement FROM public.bank_transactions WHERE company_id=NEW.company_id AND id=NEW.transaction_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Mouvement bancaire inaccessible'; END IF;
 SELECT coalesce(sum(m.amount_ttc),0) INTO used FROM public.bank_matches m WHERE m.company_id=NEW.company_id AND m.transaction_id=NEW.transaction_id AND m.corrects_id IS NULL AND NOT EXISTS(SELECT 1 FROM public.bank_matches c WHERE c.corrects_id=m.id);
 IF used+NEW.amount_ttc>abs(movement.amount_ttc) THEN RAISE EXCEPTION 'Rapprochement supérieur au mouvement bancaire'; END IF;
 IF movement.amount_ttc>0 AND NEW.invoice_id IS NOT NULL THEN
  SELECT * INTO invoice FROM public.invoices WHERE company_id=NEW.company_id AND id=NEW.invoice_id FOR UPDATE;
  IF NOT FOUND OR invoice.issue_date IS NULL OR invoice.status IN ('Annulée','Payée') OR invoice.payable_ttc<=0 THEN RAISE EXCEPTION 'Facture non rapprochable'; END IF;
  INSERT INTO public.invoice_receipts(company_id,invoice_id,amount_ttc,amount_ht,received_on) VALUES(NEW.company_id,NEW.invoice_id,NEW.amount_ttc,round(NEW.amount_ttc*greatest(invoice.total_ht-invoice.retention_rate*invoice.total_ht/100-invoice.prorata_rate*invoice.total_ht/100-invoice.advance_ht,0)/invoice.payable_ttc,2),movement.booked_on) RETURNING id INTO receipt;
  NEW.receipt_id=receipt;
 ELSIF movement.amount_ttc<0 AND NEW.expense_id IS NOT NULL THEN
  SELECT * INTO expense FROM public.expenses WHERE company_id=NEW.company_id AND id=NEW.expense_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Dépense inaccessible'; END IF;
  payable=round(expense.amount_ht*(1+expense.tva_rate/100),2);
  SELECT coalesce(sum(m.amount_ttc),0) INTO used FROM public.bank_matches m WHERE m.company_id=NEW.company_id AND m.expense_id=NEW.expense_id AND m.corrects_id IS NULL AND NOT EXISTS(SELECT 1 FROM public.bank_matches c WHERE c.corrects_id=m.id);
  IF used+NEW.amount_ttc>payable THEN RAISE EXCEPTION 'Règlement supérieur à la dépense TTC'; END IF;
  NEW.receipt_id=NULL;
 ELSE RAISE EXCEPTION 'Un crédit rapproche une facture, un débit une dépense'; END IF;
 RETURN NEW;
END $function$;
revoke all on function public.validate_bank_match() from public, anon, authenticated;

create or replace function public.correct_bank_match(_company uuid,_match uuid,_reason text,_key uuid) returns uuid language plpgsql set search_path to 'public' as $function$
DECLARE orig public.bank_matches; result uuid; BEGIN
 IF NOT public.can_access_company(_company,'invoices') OR NOT public.can_access_company(_company,'expenses') THEN RAISE EXCEPTION 'Accès bancaire refusé'; END IF;
 IF _key IS NULL THEN RAISE EXCEPTION 'Clé de correction requise'; END IF;
 SELECT * INTO orig FROM public.bank_matches WHERE id=_match AND company_id=_company;
 IF NOT FOUND THEN RAISE EXCEPTION 'Rapprochement à corriger introuvable'; END IF;
 SELECT id INTO result FROM public.bank_matches WHERE company_id=_company AND request_key=_key AND corrects_id=_match;
 IF FOUND THEN RETURN result; END IF;
 INSERT INTO public.bank_matches(company_id,transaction_id,invoice_id,expense_id,amount_ttc,request_key,corrects_id,reason) VALUES(_company,orig.transaction_id,orig.invoice_id,orig.expense_id,orig.amount_ttc,_key,_match,btrim(_reason)) RETURNING id INTO result;
 RETURN result;
END $function$;
revoke all on function public.correct_bank_match(uuid,uuid,text,uuid) from public, anon;
grant execute on function public.correct_bank_match(uuid,uuid,text,uuid) to authenticated, service_role;

;
