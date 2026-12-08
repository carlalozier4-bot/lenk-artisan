-- Documentation : appliquée via MCP. Comptes rendus de journée (dictés ou écrits) : statut pending/approved/rejected, un seul niveau de validation
-- (responsable désigné, sinon direction/dirigeant), texte original conservé si corrigé. Lecture et écriture uniquement par le serveur (service_role) ;
-- le client VIP ne voit que les comptes rendus 'approved' de son chantier.
create table if not exists public.daily_reports (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  report_date date not null,
  author_user_id uuid not null,
  author_name text not null default '',
  author_kind text not null check (author_kind in ('dirigeant','salarie','externe')),
  text text not null check (length(btrim(text)) > 0 and length(text) <= 6000),
  original_text text not null default '' check (length(original_text) <= 6000),
  source text not null default 'voice' check (source in ('voice','manual')),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewer_user_id uuid,
  edited boolean not null default false,
  decided_by uuid,
  decided_by_name text not null default '',
  decided_at timestamptz,
  decision_note text not null default '' check (length(decision_note) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists daily_reports_company_status_idx on public.daily_reports (company_id, status, created_at desc);
create index if not exists daily_reports_project_approved_idx on public.daily_reports (project_id, report_date desc) where status = 'approved';
create index if not exists daily_reports_author_idx on public.daily_reports (author_user_id, created_at desc);
alter table public.daily_reports enable row level security;
revoke all on public.daily_reports from anon, authenticated;
grant all on public.daily_reports to service_role;
