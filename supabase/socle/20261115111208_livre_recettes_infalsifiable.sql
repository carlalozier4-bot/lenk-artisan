-- Socle LENK OS, migration 20261115111208 (livre_recettes_infalsifiable), copiée depuis l'historique de la base BTP.
-- Relevés bancaires importés (le fichier original est conservé dans un espace privé)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bank-statements', 'bank-statements', false, 8388608, array['application/pdf','image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create table public.bank_statements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  file_name text not null default '',
  file_sha256 text not null,
  storage_path text not null,
  mime text not null,
  page_count int not null default 1 check (page_count between 1 and 60),
  pages_read int[] not null default '{}',
  bank_name text not null default '',
  period_start date,
  period_end date,
  opening_balance numeric(14,2),
  closing_balance numeric(14,2),
  computed_diff numeric(14,2),
  line_count int not null default 0,
  skipped_lines int not null default 0,
  status text not null default 'en_lecture' check (status in ('en_lecture','controle_ok','a_controler','confirme')),
  uploaded_by uuid not null,
  created_at timestamptz not null default now(),
  confirmed_by uuid,
  confirmed_at timestamptz,
  unique (company_id, file_sha256)
);
alter table public.bank_statements enable row level security;
revoke all on public.bank_statements from anon, authenticated;
grant select, insert, update on public.bank_statements to service_role;

-- Livre des recettes et registre des achats : écritures chaînées, jamais modifiées ni supprimées
create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  seq bigint not null,
  kind text not null check (kind in ('recette','achat')),
  entry_type text not null default 'ecriture' check (entry_type in ('ecriture','annulation')),
  booked_on date not null,
  label text not null check (length(label) between 1 and 300),
  counterparty text not null default '',
  amount_ttc numeric(14,2) not null check (amount_ttc > 0),
  payment_mode text not null default '' check (payment_mode in ('','virement','prelevement','carte','cheque','especes','autre')),
  reference text not null default '',
  source text not null check (source in ('releve_ia','manuel')),
  statement_id uuid references public.bank_statements(id) on delete cascade,
  source_key text,
  correction_of uuid references public.ledger_entries(id) on delete cascade,
  reason text not null default '',
  created_by uuid not null,
  created_at timestamptz not null default now(),
  prev_hash text not null,
  hash text not null,
  unique (company_id, seq),
  unique (correction_of),
  unique (company_id, source_key)
);
create index ledger_entries_company_date on public.ledger_entries (company_id, booked_on);
alter table public.ledger_entries enable row level security;
revoke all on public.ledger_entries from anon, authenticated;
grant select, insert on public.ledger_entries to service_role;

-- Empreinte d'une écriture : tout ce qui compte, plus l'empreinte de la précédente
create or replace function public.ledger_digest(e public.ledger_entries) returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(
    e.prev_hash || '|' || e.company_id || '|' || e.seq || '|' || e.kind || '|' || e.entry_type || '|' || e.booked_on || '|' ||
    e.label || '|' || e.counterparty || '|' || to_char(e.amount_ttc, 'FM999999999990.00') || '|' || e.payment_mode || '|' ||
    e.reference || '|' || e.source || '|' || coalesce(e.statement_id::text, '') || '|' || coalesce(e.correction_of::text, '') || '|' ||
    e.reason || '|' || e.created_by || '|' || to_char(e.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
    'UTF8')), 'hex');
$$;

create or replace function public.ledger_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_seq bigint; v_hash text; orig public.ledger_entries;
begin
  perform pg_advisory_xact_lock(hashtextextended('ledger:' || new.company_id::text, 0));
  select seq, hash into v_seq, v_hash from public.ledger_entries where company_id = new.company_id order by seq desc limit 1;
  new.seq := coalesce(v_seq, 0) + 1;
  new.prev_hash := coalesce(v_hash, repeat('0', 64));
  new.created_at := now();
  if new.entry_type = 'annulation' then
    select * into orig from public.ledger_entries where id = new.correction_of and company_id = new.company_id;
    if not found or orig.entry_type <> 'ecriture' or orig.kind <> new.kind or orig.amount_ttc <> new.amount_ttc then
      raise exception 'Annulation invalide : elle doit reprendre exactement une écriture existante.';
    end if;
    if length(trim(new.reason)) < 10 then raise exception 'Motif obligatoire (10 caractères minimum).'; end if;
    new.booked_on := (now() at time zone 'Europe/Paris')::date;
  else
    if new.correction_of is not null then raise exception 'Une écriture ne peut pas en corriger une autre.'; end if;
    if new.booked_on > (now() at time zone 'Europe/Paris')::date then raise exception 'Date dans le futur.'; end if;
  end if;
  new.hash := public.ledger_digest(new);
  return new;
end $$;
create trigger ledger_entries_before_insert before insert on public.ledger_entries for each row execute function public.ledger_before_insert();

create or replace function public.ledger_forbid_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.companies where id = old.company_id) then
    return old; -- suppression complète de l'entreprise uniquement
  end if;
  raise exception 'Le livre des recettes et le registre des achats ne peuvent être ni modifiés ni supprimés : utilisez une annulation motivée.';
end $$;
create trigger ledger_entries_no_update before update on public.ledger_entries for each row execute function public.ledger_forbid_change();
create trigger ledger_entries_no_delete before delete on public.ledger_entries for each row execute function public.ledger_forbid_change();
create trigger ledger_entries_no_truncate before truncate on public.ledger_entries for each statement execute function public.ledger_forbid_change();

-- Relevés : jamais supprimés ; seules les étapes de lecture et de confirmation sont possibles
create or replace function public.bank_statements_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.companies where id = old.company_id) then return old; end if;
    raise exception 'Un relevé importé ne peut pas être supprimé.';
  end if;
  if new.id <> old.id or new.company_id <> old.company_id or new.file_sha256 <> old.file_sha256 or new.storage_path <> old.storage_path or new.uploaded_by <> old.uploaded_by or new.created_at <> old.created_at or new.page_count <> old.page_count then
    raise exception 'Relevé non modifiable.';
  end if;
  if old.status in ('controle_ok','confirme') then raise exception 'Relevé non modifiable.'; end if;
  if old.status = 'a_controler' and not (new.status = 'confirme' and new.confirmed_by is not null and new.confirmed_at is not null) then
    raise exception 'Un relevé à contrôler ne peut être que confirmé.';
  end if;
  return new;
end $$;
create trigger bank_statements_guard_u before update on public.bank_statements for each row execute function public.bank_statements_guard();
create trigger bank_statements_guard_d before delete on public.bank_statements for each row execute function public.bank_statements_guard();

create or replace function public.ledger_verify(_company uuid)
returns table (ok boolean, broken_seq bigint, entries bigint, last_hash text)
language plpgsql stable security definer set search_path = public as $$
declare r public.ledger_entries; prev text := repeat('0', 64); n bigint := 0; expected bigint := 1;
begin
  for r in select * from public.ledger_entries where company_id = _company order by seq loop
    n := n + 1;
    if r.seq <> expected or r.prev_hash <> prev or r.hash <> public.ledger_digest(r) then
      return query select false, r.seq, n, prev; return;
    end if;
    prev := r.hash; expected := expected + 1;
  end loop;
  return query select true, null::bigint, n, prev;
end $$;
revoke execute on function public.ledger_verify(uuid) from public, anon, authenticated;
grant execute on function public.ledger_verify(uuid) to service_role;

;
