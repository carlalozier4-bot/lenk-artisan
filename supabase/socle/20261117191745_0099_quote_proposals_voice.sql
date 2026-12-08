-- Socle LENK OS, migration 20261117191745 (0099_quote_proposals_voice), copiée depuis l'historique de la base BTP.
alter table public.quote_proposals
  add column if not exists source text not null default 'manual' check (source in ('manual','voice')),
  add column if not exists transcript text not null default '';
;
