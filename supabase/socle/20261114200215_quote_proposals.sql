-- Socle LENK OS, migration 20261114200215 (quote_proposals), copiée depuis l'historique de la base BTP.
create table public.quote_proposals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  proposed_by uuid not null,
  proposed_by_name text not null default '',
  client_id uuid not null references public.clients(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 200),
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 30),
  notes text not null default '' check (length(notes) <= 1000),
  total_ht numeric not null default 0 check (total_ht >= 0),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by uuid,
  decided_at timestamptz,
  decision_note text not null default '' check (length(decision_note) <= 300),
  quote_id uuid references public.quotes(id) on delete set null,
  created_at timestamptz not null default now()
);
create index quote_proposals_company_status on public.quote_proposals(company_id, status, created_at desc);
alter table public.quote_proposals enable row level security;
revoke all on public.quote_proposals from anon, authenticated;
grant select, insert, update, delete on public.quote_proposals to service_role;
;
