-- Plafond mensuel d'annonces du catalogue par négociateur (aucune ligne = pas de plafond).
create table if not exists public.catalog_user_limits (
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null,
  monthly_limit integer not null check (monthly_limit >= 0),
  updated_at timestamptz not null default now(),
  primary key (company_id, user_id)
);
create table if not exists public.catalog_user_usage (
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null,
  month text not null,
  units integer not null default 0 check (units >= 0),
  primary key (company_id, user_id, month)
);
alter table public.catalog_user_limits enable row level security;
alter table public.catalog_user_usage enable row level security;
revoke all on public.catalog_user_limits, public.catalog_user_usage from anon, authenticated;

create or replace function public.catalog_user_add(_company uuid, _user uuid, _month text, _n integer)
returns void language sql security definer set search_path = public as $$
  insert into public.catalog_user_usage(company_id, user_id, month, units) values (_company, _user, _month, _n)
  on conflict (company_id, user_id, month) do update set units = public.catalog_user_usage.units + excluded.units
$$;
revoke all on function public.catalog_user_add(uuid,uuid,text,integer) from public, anon, authenticated;
grant execute on function public.catalog_user_add(uuid,uuid,text,integer) to service_role;
