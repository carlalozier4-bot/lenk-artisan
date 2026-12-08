-- Socle LENK OS, migration 20261118145953 (regulatory_digests), copiée depuis l'historique de la base BTP.
create table if not exists public.regulatory_digests (
  week_start date primary key,
  body text not null check (length(trim(body)) > 0),
  generated_at timestamptz not null default now()
);
alter table public.regulatory_digests enable row level security;
revoke all on public.regulatory_digests from anon, authenticated;
grant select on public.regulatory_digests to authenticated;
grant all on public.regulatory_digests to service_role;
drop policy if exists regulatory_digests_read on public.regulatory_digests;
create policy regulatory_digests_read on public.regulatory_digests for select to authenticated using (true);
comment on table public.regulatory_digests is 'Résumé hebdomadaire de veille réglementaire (généré par IA depuis des sources officielles, écrit uniquement par le serveur).';
;
