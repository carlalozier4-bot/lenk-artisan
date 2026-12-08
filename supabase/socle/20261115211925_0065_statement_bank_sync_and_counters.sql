-- Socle LENK OS, migration 20261115211925 (0065_statement_bank_sync_and_counters), copiée depuis l'historique de la base BTP.
alter table public.companies add column if not exists import_counted_from timestamptz;

create or replace function public.sync_statement_to_bank(_company uuid, _statement uuid) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare acc uuid; n integer; f record;
begin
  select period_start, opening_balance into f from public.bank_statements
    where company_id = _company and opening_balance is not null and period_start is not null and status <> 'en_lecture' order by period_start limit 1;
  if not found then return 0; end if;
  select id into acc from public.bank_accounts where company_id = _company and name = 'Compte courant (relevés importés)' limit 1;
  if acc is null then
    insert into public.bank_accounts(company_id, name, opening_date, opening_balance) values (_company, 'Compte courant (relevés importés)', f.period_start - 1, f.opening_balance) returning id into acc;
  else
    update public.bank_accounts set opening_date = f.period_start - 1, opening_balance = f.opening_balance where id = acc;
  end if;
  insert into public.bank_transactions(company_id, account_id, booked_on, label, amount_ttc, external_key)
    select e.company_id, acc, e.booked_on, e.label, case when e.kind = 'recette' then e.amount_ttc else -e.amount_ttc end, 'releve:' || e.source_key
    from public.ledger_entries e
    where e.company_id = _company and e.statement_id = _statement and e.entry_type = 'ecriture' and e.source_key is not null and e.amount_ttc <> 0 and e.booked_on >= f.period_start - 1 and e.booked_on <= current_date
    on conflict (company_id, account_id, external_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.sync_statement_to_bank(uuid, uuid) from public, anon, authenticated;
grant execute on function public.sync_statement_to_bank(uuid, uuid) to service_role;

update public.companies set import_counted_from = now(), analysis_credits = 2 where id = '754e2de8-78cf-4a2f-8f49-53f085800bc7';
delete from public.statement_analyses where company_id = '754e2de8-78cf-4a2f-8f49-53f085800bc7' and statement_id in (select id from public.bank_statements where company_id = '754e2de8-78cf-4a2f-8f49-53f085800bc7' and status = 'en_lecture');
select public.sync_statement_to_bank(company_id, id) from public.bank_statements where status <> 'en_lecture';
;
