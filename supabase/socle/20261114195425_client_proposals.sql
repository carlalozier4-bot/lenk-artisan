-- Socle LENK OS, migration 20261114195425 (client_proposals), copiée depuis l'historique de la base BTP.
create table public.client_proposals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  proposed_by uuid not null,
  proposed_by_name text not null default '',
  name text not null check (length(trim(name)) between 1 and 200),
  first_name text not null default '' check (length(first_name) <= 200),
  client_type text not null default 'particulier' check (client_type in ('particulier','professionnel')),
  phone text not null default '' check (length(phone) <= 40),
  email text not null default '' check (length(email) <= 200),
  address text not null default '' check (length(address) <= 300),
  city text not null default '' check (length(city) <= 120),
  siret text not null default '' check (length(siret) <= 20),
  notes text not null default '' check (length(notes) <= 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by uuid,
  decided_at timestamptz,
  decision_note text not null default '' check (length(decision_note) <= 300),
  client_id uuid references public.clients(id) on delete set null,
  created_at timestamptz not null default now()
);
create index client_proposals_company_status on public.client_proposals(company_id, status, created_at desc);
alter table public.client_proposals enable row level security;
revoke all on public.client_proposals from anon, authenticated;
grant select, insert, update, delete on public.client_proposals to service_role;
;
