-- Espace propriétaire : devis de travaux soumis à l'accord du propriétaire (depuis un ticket d'intervention).
alter table public.immo_tickets
  add column if not exists quote_amount numeric(10,2),
  add column if not exists quote_label text not null default '',
  add column if not exists owner_decision text not null default '' check (owner_decision in ('','en_attente','accepte','refuse')),
  add column if not exists owner_comment text not null default '',
  add column if not exists owner_decided_at timestamptz;
