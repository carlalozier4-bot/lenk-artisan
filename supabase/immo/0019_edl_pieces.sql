-- État des lieux pièce par pièce : dictée analysée, photos obligatoires, relecture avant signature.
create table if not exists public.immo_inspection_rooms (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  inspection_id uuid not null references public.immo_inspections(id) on delete cascade,
  room text not null check (length(room) between 1 and 80),
  position integer not null default 0,
  transcript text not null default '' check (length(transcript) <= 6000),
  items jsonb not null default '[]'::jsonb,
  summary text not null default '' check (length(summary) <= 2000),
  photo_paths text[] not null default '{}',
  reviewed boolean not null default false,
  created_at timestamptz not null default now(),
  unique (inspection_id, room)
);
create index if not exists immo_inspection_rooms_idx on public.immo_inspection_rooms(company_id, inspection_id, position);
alter table public.immo_inspection_rooms enable row level security;
drop policy if exists immo_inspection_rooms_tenant on public.immo_inspection_rooms;
create policy immo_inspection_rooms_tenant on public.immo_inspection_rooms for all to authenticated
  using (public.can_access_company(company_id, 'immo')) with check (public.can_access_company(company_id, 'immo'));
grant select, insert, update, delete on public.immo_inspection_rooms to authenticated;
grant all on public.immo_inspection_rooms to service_role;

-- Une pièce d'un état des lieux signé ne peut plus être modifiée.
create or replace function public.immo_inspection_rooms_guard() returns trigger language plpgsql as $$
begin
  if exists (select 1 from public.immo_inspections i where i.id = new.inspection_id and i.signed_on is not null) then
    raise exception 'Un état des lieux signé ne peut plus être modifié.';
  end if;
  return new;
end $$;
drop trigger if exists immo_inspection_rooms_guard on public.immo_inspection_rooms;
create trigger immo_inspection_rooms_guard before insert or update on public.immo_inspection_rooms
  for each row execute function public.immo_inspection_rooms_guard();

-- Signature impossible tant qu'une pièce n'a pas au moins 1 photo et sa relecture.
create or replace function public.immo_inspection_photos_guard() returns trigger language plpgsql as $$
begin
  if new.signed_on is not null and old.signed_on is null then
    if not exists (select 1 from public.immo_inspection_rooms r where r.inspection_id = new.id) then
      raise exception 'Faites d''abord le relevé pièce par pièce (photo obligatoire dans chaque pièce).';
    end if;
    if exists (
      select 1 from public.immo_inspection_rooms r
      where r.inspection_id = new.id and (coalesce(array_length(r.photo_paths, 1), 0) = 0 or not r.reviewed)
    ) then
      raise exception 'Chaque pièce doit avoir au moins 1 photo et être validée avant la signature.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists immo_inspection_photos_guard on public.immo_inspections;
create trigger immo_inspection_photos_guard before update on public.immo_inspections
  for each row execute function public.immo_inspection_photos_guard();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('immo-edl-photos', 'immo-edl-photos', false, 6291456, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 6291456, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

-- L'analyse des états des lieux dictés ne consomme pas non plus le quota « Lectures IA des justificatifs ».
create or replace function public.ai_quota_status(_company uuid)
returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select jsonb_build_object(
    'used', (select count(*) from public.ai_usage u where u.company_id = c.id
              and u.kind not like 'assistant_%' and u.kind not like 'statement%'
              and u.kind not like 'voice%' and u.kind <> 'transcription' and u.kind <> 'bank_matching'
              and u.kind <> 'trade_news' and u.kind <> 'edl_analysis' and u.kind <> 'legal_letter' and u.kind <> 'site_report'
              and u.kind not like 'document\_%' and u.kind not like '%\_suite'
              and u.created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris')),
    'quota', coalesce(c.ai_quota_override,
                      (select q.monthly_quota from public.ai_plan_quotas q where q.plan = coalesce(nullif(c.plan,''),'essai')),
                      (select q.monthly_quota from public.ai_plan_quotas q where q.plan = 'essai'),
                      5),
    'credits', c.ai_credits,
    'unlimited', c.ai_unlimited)
  from public.companies c
  where c.id = _company and public.can_access_company(c.id, 'invoices')
$function$;

-- Signature de l'état des lieux confirmée par un code à usage unique envoyé au locataire.
alter table public.immo_inspections
  add column if not exists signed_method text,
  add column if not exists signed_to text;
create table if not exists public.immo_inspection_codes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  inspection_id uuid not null references public.immo_inspections(id) on delete cascade,
  code_hash text not null,
  sent_to text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists immo_inspection_codes_idx on public.immo_inspection_codes(inspection_id, created_at desc);
alter table public.immo_inspection_codes enable row level security;
revoke all on public.immo_inspection_codes from anon, authenticated;
grant all on public.immo_inspection_codes to service_role;
