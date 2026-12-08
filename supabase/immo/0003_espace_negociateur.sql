-- Espace négociateur : lien négociateur ↔ fiche salarié (compte invité), carte T / formation, clients attribués,
-- bons de visite signés et trajets de visite. Accès collaborateur uniquement via le serveur (contrôle « ses dossiers »).

alter table public.immo_negotiators
  add column if not exists employee_id uuid references public.employees(id) on delete set null,
  add column if not exists cci_expires_on date,
  add column if not exists training_period_end date,
  add column if not exists training_hours_done numeric(5,1) not null default 0 check (training_hours_done >= 0);
create unique index if not exists immo_negotiators_employee_uq on public.immo_negotiators(employee_id) where employee_id is not null;

alter table public.clients add column if not exists immo_negotiator_id uuid references public.immo_negotiators(id) on delete set null;
create index if not exists clients_immo_negotiator_idx on public.clients(immo_negotiator_id);

-- Bon de visite : signé par le visiteur sur le téléphone du négociateur. Une fois signé, il n'est plus modifiable.
create table if not exists public.immo_visit_slips (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  negotiator_id uuid references public.immo_negotiators(id) on delete set null,
  mandate_id uuid references public.immo_mandates(id) on delete set null,
  visited_at timestamptz not null default now(),
  visitor_name text not null,
  visitor_phone text not null default '',
  visitor_email text not null default '',
  property_label text not null default '',
  signature_png text not null check (signature_png like 'data:image/png;base64,%' and length(signature_png) < 300000),
  feedback_interest smallint check (feedback_interest between 1 and 5),
  feedback_positive text not null default '',
  feedback_negative text not null default '',
  feedback_price text not null default '',
  created_at timestamptz not null default now()
);
create or replace function public.immo_visit_slip_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then raise exception 'Un bon de visite signé ne peut pas être supprimé.'; end if;
  if (new.company_id, new.visited_at, new.visitor_name, new.visitor_phone, new.visitor_email, new.property_label, new.signature_png, new.mandate_id)
     is distinct from (old.company_id, old.visited_at, old.visitor_name, old.visitor_phone, old.visitor_email, old.property_label, old.signature_png, old.mandate_id) then
    raise exception 'Un bon de visite signé ne peut pas être modifié (seul le compte rendu peut être complété).';
  end if;
  return new;
end $$;
drop trigger if exists immo_visit_slip_guard_upd on public.immo_visit_slips;
drop trigger if exists immo_visit_slip_guard_del on public.immo_visit_slips;
create trigger immo_visit_slip_guard_upd before update on public.immo_visit_slips for each row execute function public.immo_visit_slip_guard();
create trigger immo_visit_slip_guard_del before delete on public.immo_visit_slips for each row execute function public.immo_visit_slip_guard();
revoke execute on function public.immo_visit_slip_guard() from public, anon, authenticated;

create table if not exists public.immo_trips (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  negotiator_id uuid not null references public.immo_negotiators(id) on delete cascade,
  trip_date date not null default current_date,
  purpose text not null,
  mandate_id uuid references public.immo_mandates(id) on delete set null,
  km numeric(7,1) not null check (km > 0 and km < 2000),
  created_at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['immo_visit_slips','immo_trips'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t||'_tenant', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_access_company(company_id, ''immo'')) with check (public.can_access_company(company_id, ''immo''))', t||'_tenant', t);
    execute format('create index if not exists %I on public.%I (company_id, negotiator_id)', t||'_company_idx', t);
  end loop;
end $$;

-- Invitations : accepter tous les droits proposés par l'écran Équipe & accès, dont l'espace négociateur.
alter table public.company_invitations drop constraint if exists invitation_permissions_allowed;
alter table public.company_invitations add constraint invitation_permissions_allowed check (
  permissions <@ array['timesheets','site_logs','clients_propose','quotes_propose','validator','final_validator','immo_collab']::text[] and cardinality(permissions) > 0
);
