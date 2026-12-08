-- Classement d'un mouvement bancaire sans pièce (frais bancaires, impôts, cotisations, loyers…) : le mouvement est « traité » par une catégorie
-- au lieu d'une facture ou d'une dépense. Comme bank_matches : on n'efface jamais, on corrige avec un motif (la trace reste).
create table if not exists public.bank_classifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  transaction_id uuid not null,
  post text not null check (length(btrim(post)) between 2 and 120),
  amount_ttc numeric not null check (amount_ttc > 0),
  request_key uuid not null,
  corrects_id uuid references public.bank_classifications(id),
  reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (company_id, request_key),
  foreign key (company_id, transaction_id) references public.bank_transactions(company_id, id),
  check (corrects_id is null or (reason is not null and length(btrim(reason)) >= 10))
);
create index if not exists bank_classifications_tx on public.bank_classifications (company_id, transaction_id);
alter table public.bank_classifications enable row level security;
drop policy if exists bank_classifications_access on public.bank_classifications;
create policy bank_classifications_access on public.bank_classifications for all
  using (public.can_access_company(company_id, 'invoices') and public.can_access_company(company_id, 'expenses'))
  with check (public.can_access_company(company_id, 'invoices') and public.can_access_company(company_id, 'expenses'));
revoke all on public.bank_classifications from anon, authenticated;
grant select, insert on public.bank_classifications to authenticated;
grant all on public.bank_classifications to service_role;

-- Reste à traiter d'un mouvement = |montant| − rapprochements effectifs − classements effectifs (un rapprochement/classement corrigé ne compte plus).
create or replace function public.bank_tx_rest(_company uuid, _transaction uuid) returns numeric
language sql stable security definer set search_path to 'public' as $$
  select abs(t.amount_ttc)
    - coalesce((select sum(m.amount_ttc) from public.bank_matches m where m.company_id = t.company_id and m.transaction_id = t.id and m.corrects_id is null
                 and not exists (select 1 from public.bank_matches c where c.corrects_id = m.id)), 0)
    - coalesce((select sum(k.amount_ttc) from public.bank_classifications k where k.company_id = t.company_id and k.transaction_id = t.id and k.corrects_id is null
                 and not exists (select 1 from public.bank_classifications c where c.corrects_id = k.id)), 0)
  from public.bank_transactions t where t.company_id = _company and t.id = _transaction
$$;
revoke all on function public.bank_tx_rest(uuid, uuid) from public, anon;
grant execute on function public.bank_tx_rest(uuid, uuid) to authenticated, service_role;

create or replace function public.classify_bank(_company uuid, _transaction uuid, _post text, _amount numeric, _key uuid) returns uuid
language plpgsql set search_path to 'public' as $$
declare result uuid; rest numeric;
begin
  if not public.can_access_company(_company, 'invoices') or not public.can_access_company(_company, 'expenses') then raise exception 'Accès bancaire refusé'; end if;
  if _key is null then raise exception 'Clé de classement requise'; end if;
  perform 1 from public.bank_transactions where company_id = _company and id = _transaction for update;
  if not found then raise exception 'Mouvement introuvable'; end if;
  select id into result from public.bank_classifications where company_id = _company and request_key = _key and transaction_id = _transaction and amount_ttc = _amount;
  if found then return result; end if;
  rest := public.bank_tx_rest(_company, _transaction);
  if _amount is null or _amount <= 0 or _amount > rest + 0.005 then raise exception 'Montant supérieur au reste à traiter du mouvement'; end if;
  insert into public.bank_classifications(company_id, transaction_id, post, amount_ttc, request_key) values (_company, _transaction, btrim(_post), _amount, _key) returning id into result;
  return result;
end $$;

create or replace function public.correct_bank_classification(_company uuid, _classification uuid, _reason text, _key uuid) returns uuid
language plpgsql set search_path to 'public' as $$
declare orig public.bank_classifications; result uuid;
begin
  if not public.can_access_company(_company, 'invoices') or not public.can_access_company(_company, 'expenses') then raise exception 'Accès bancaire refusé'; end if;
  if _key is null then raise exception 'Clé de correction requise'; end if;
  select * into orig from public.bank_classifications where id = _classification and company_id = _company and corrects_id is null;
  if not found then raise exception 'Classement à corriger introuvable'; end if;
  select id into result from public.bank_classifications where company_id = _company and request_key = _key and corrects_id = _classification;
  if found then return result; end if;
  if exists (select 1 from public.bank_classifications where corrects_id = _classification) then raise exception 'Ce classement est déjà corrigé'; end if;
  insert into public.bank_classifications(company_id, transaction_id, post, amount_ttc, request_key, corrects_id, reason)
    values (_company, orig.transaction_id, orig.post, orig.amount_ttc, _key, _classification, btrim(_reason)) returning id into result;
  return result;
end $$;
grant execute on function public.classify_bank(uuid, uuid, text, numeric, uuid), public.correct_bank_classification(uuid, uuid, text, uuid) to authenticated;
