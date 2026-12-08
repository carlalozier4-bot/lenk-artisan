-- LENK OS Hôtellerie : espaces par rôle (signalements de pannes) et réservation en ligne pour le site de l'établissement.

-- Signalements : le ménage ou l'accueil signale un problème, la maintenance le traite.
create table public.hotel_issues (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  unit_id uuid references public.hotel_units(id) on delete set null,
  title text not null check (length(trim(title)) between 1 and 200),
  details text not null default '' check (length(details) <= 2000),
  priority text not null default 'Normal' check (priority in ('Normal','Urgent')),
  status text not null default 'Ouvert' check (status in ('Ouvert','En cours','Résolu')),
  reported_by text not null default '',
  resolved_by text not null default '',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index hotel_issues_company_idx on public.hotel_issues (company_id, status);
create or replace function public.hotel_issue_same_company() returns trigger language plpgsql set search_path = public as $$
begin
  if new.unit_id is not null and not exists (select 1 from public.hotel_units where id = new.unit_id and company_id = new.company_id) then
    raise exception 'Hébergement inconnu pour cet établissement.'; end if;
  return new;
end $$;
create trigger hotel_issues_company before insert or update on public.hotel_issues for each row execute function public.hotel_issue_same_company();

-- Réservation en ligne : une page publique par établissement, activable.
create table public.hotel_online_booking (
  company_id uuid primary key references public.companies(id) on delete cascade,
  enabled boolean not null default false,
  slug text not null unique default encode(gen_random_bytes(6), 'hex'),
  welcome_message text not null default '' check (length(welcome_message) <= 1000),
  updated_at timestamptz not null default now()
);

alter table public.hotel_bookings add column online_request boolean not null default false;

do $$ declare t text; begin
  foreach t in array array['hotel_issues','hotel_online_booking'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_access_company(company_id, ''immo'')) with check (public.can_access_company(company_id, ''immo''))', t || '_tenant', t);
  end loop;
end $$;
