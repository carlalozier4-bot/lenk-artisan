-- Socle LENK OS, migration 20261118151016 (trade_news_journal), copiée depuis l'historique de la base BTP.
drop table if exists public.regulatory_digests;
create table if not exists public.trade_news (
  id uuid primary key default gen_random_uuid(),
  url text not null unique check (url ~ '^https://'),
  title text not null check (length(trim(title)) > 0),
  summary text not null default '',
  category text not null check (category in ('Réglementation','Fiscal & social','Aides & financement','Marché & matériaux','Sécurité & santé','Technique & normes','Facturation électronique')),
  trades text[] not null default '{tous}',
  source text not null default '',
  published_on date not null,
  created_at timestamptz not null default now()
);
create index if not exists trade_news_published on public.trade_news (published_on desc);
alter table public.trade_news enable row level security;
revoke all on public.trade_news from anon, authenticated;
grant select on public.trade_news to authenticated;
grant all on public.trade_news to service_role;
drop policy if exists trade_news_read on public.trade_news;
create policy trade_news_read on public.trade_news for select to authenticated using (true);
comment on table public.trade_news is 'Journal d''actualités du bâtiment (réglementation, fiscal, aides, marché, technique) alimenté chaque jour par le serveur à partir de sources officielles et professionnelles.';
;
