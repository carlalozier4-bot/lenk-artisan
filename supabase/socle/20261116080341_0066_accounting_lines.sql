-- Socle LENK OS, migration 20261116080341 (0066_accounting_lines), copiée depuis l'historique de la base BTP.
create table public.acc_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  fiscal_year integer not null check (fiscal_year between 2000 and 2100),
  ecriture_num integer not null check (ecriture_num > 0),
  journal_code text not null,
  journal_lib text not null,
  ecriture_date date not null,
  compte_num text not null check (compte_num ~ '^[0-9]{3,}$'),
  compte_lib text not null,
  aux_num text,
  aux_lib text,
  piece_ref text not null default '',
  piece_date date not null,
  ecriture_lib text not null check (length(btrim(ecriture_lib)) > 0),
  debit numeric(14,2) not null default 0 check (debit >= 0),
  credit numeric(14,2) not null default 0 check (credit >= 0),
  let_key text,
  valid_date date,
  source text not null,
  line_no integer not null,
  created_at timestamptz not null default now(),
  check (not (debit > 0 and credit > 0)),
  unique (company_id, source, line_no)
);
create index acc_lines_year_idx on public.acc_lines (company_id, fiscal_year, ecriture_num);
alter table public.acc_lines enable row level security;
create policy acc_lines_read on public.acc_lines for select to authenticated using (public.can_access_company(company_id, 'invoices'));
grant select on public.acc_lines to authenticated;
grant select, insert, update, delete on public.acc_lines to service_role;

create or replace function public.acc_lines_lock() returns trigger language plpgsql as $$
begin
  if old.valid_date is not null and (tg_op = 'DELETE' or row(new.*) is distinct from row(old.*)) then
    raise exception 'Écriture comptable validée : modification impossible';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger acc_lines_lock_trg before update or delete on public.acc_lines for each row execute function public.acc_lines_lock();

create or replace function public.acc_lines_year_locked() returns trigger language plpgsql as $$
begin
  if exists (select 1 from public.acc_lines l where l.company_id = new.company_id and l.fiscal_year = new.fiscal_year and l.valid_date is not null) and new.valid_date is null then
    raise exception 'Exercice % validé : aucune nouvelle écriture', new.fiscal_year;
  end if;
  return new;
end $$;
create trigger acc_lines_year_locked_trg before insert on public.acc_lines for each row execute function public.acc_lines_year_locked();
;
