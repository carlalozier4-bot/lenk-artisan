-- Socle LENK OS, migration 20261115111303 (bank_statements_lines_sum), copiée depuis l'historique de la base BTP.
alter table public.bank_statements
  add column lines_sum numeric(14,2) not null default 0,
  add column duplicate_lines int not null default 0;
;
