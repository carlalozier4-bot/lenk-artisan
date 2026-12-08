-- LENK OS Hôtellerie : synchronisation des calendriers (iCal) avec Airbnb, Booking.com, Abritel, Gîtes de France…
-- Import : chaque lien « exporter le calendrier » d'une plateforme crée des séjours « à compléter » qui bloquent les dates.
-- Export : chaque hébergement a un lien secret que l'on colle dans les plateformes pour qu'elles bloquent les dates réservées ici.

-- Lien secret d'export par hébergement (48 caractères hexadécimaux, comme le flux du planning du socle).
alter table public.hotel_units add column ical_token text not null default encode(gen_random_bytes(24), 'hex');
create unique index hotel_units_ical_token_idx on public.hotel_units (ical_token);

create table public.hotel_calendar_links (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  unit_id uuid not null references public.hotel_units(id) on delete cascade,
  channel_id uuid references public.hotel_channels(id) on delete set null,
  url text not null check (url ~ '^https://[^\s]+$' and length(url) <= 2000),
  import_blocked boolean not null default false,
  active boolean not null default true,
  last_synced_at timestamptz,
  last_status text not null default 'Jamais synchronisé',
  last_message text not null default '',
  events_count integer not null default 0,
  created_at timestamptz not null default now(),
  unique (unit_id, url)
);

-- Séjours importés : identifiant de l'événement chez la plateforme, lien d'origine, et drapeau « à compléter ».
alter table public.hotel_bookings add column external_uid text;
alter table public.hotel_bookings add column source_link_id uuid references public.hotel_calendar_links(id) on delete set null;
alter table public.hotel_bookings add column needs_completion boolean not null default false;
create unique index hotel_bookings_external_uid_idx on public.hotel_bookings (source_link_id, external_uid) where external_uid is not null;

-- Le lien doit viser un hébergement (et un canal) du même établissement.
create or replace function public.hotel_calendar_same_company() returns trigger language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from public.hotel_units where id = new.unit_id and company_id = new.company_id) then
    raise exception 'Hébergement inconnu pour cet établissement.'; end if;
  if new.channel_id is not null and not exists (select 1 from public.hotel_channels where id = new.channel_id and company_id = new.company_id) then
    raise exception 'Canal inconnu pour cet établissement.'; end if;
  return new;
end $$;
revoke execute on function public.hotel_calendar_same_company() from public, anon, authenticated;
create trigger hotel_calendar_links_company before insert or update on public.hotel_calendar_links for each row execute function public.hotel_calendar_same_company();

alter table public.hotel_calendar_links enable row level security;
revoke all on public.hotel_calendar_links from anon;
grant select, insert, update, delete on public.hotel_calendar_links to authenticated;
grant all on public.hotel_calendar_links to service_role;
create policy hotel_calendar_links_tenant on public.hotel_calendar_links for all to authenticated
  using (public.can_access_company(company_id, 'immo')) with check (public.can_access_company(company_id, 'immo'));
create index hotel_calendar_links_company_idx on public.hotel_calendar_links (company_id);
