-- Documentation : appliquée via MCP. Pointage hors ligne : client_id (clé d'idempotence générée sur le téléphone,
-- unique par entreprise) et source « hors_ligne » (heure relevée sur le téléphone, signalée au dirigeant).
alter table public.time_punches add column if not exists client_id uuid;
create unique index if not exists time_punches_client_id_uq on public.time_punches (company_id, client_id) where client_id is not null;
alter table public.time_punches drop constraint if exists time_punches_source_check;
alter table public.time_punches add constraint time_punches_source_check check (source = any (array['salarie','dirigeant','hors_ligne']));
