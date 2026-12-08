-- Appliquée via Supabase (apply_migration 0099_quote_proposals_voice).
-- Devis dicté : origine (manual / voice) et texte dicté conservés avec la proposition de devis, comme pour les clients dictés.
alter table public.quote_proposals
  add column if not exists source text not null default 'manual' check (source in ('manual','voice')),
  add column if not exists transcript text not null default '';
