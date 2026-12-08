-- État des lieux plus complet : compteurs détaillés, clés, chauffage, détecteur de fumée, état général.
alter table public.immo_inspections add column if not exists water_cold text not null default '';
alter table public.immo_inspections add column if not exists water_hot text not null default '';
alter table public.immo_inspections add column if not exists elec_index text not null default '';
alter table public.immo_inspections add column if not exists elec_hc_index text not null default '';
alter table public.immo_inspections add column if not exists gas_index text not null default '';
alter table public.immo_inspections add column if not exists heating text not null default '';
alter table public.immo_inspections add column if not exists keys_detail text not null default '';
alter table public.immo_inspections add column if not exists smoke_detector boolean not null default false;
alter table public.immo_inspections add column if not exists general_state text not null default '';
