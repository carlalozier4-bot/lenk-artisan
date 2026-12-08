-- LENK OS Automobile — 0005
-- 1) Espaces VIP clients (acquéreurs, déposants en dépôt-vente, clients gestion de parc) :
--    invitation à usage unique (7 jours) puis compte e-mail + mot de passe, accès coupable à tout moment.
--    Payant comme en Immo : le client règle le négoce (son propre lien de paiement), LENK OS facture le négoce par profil actif.
-- 2) Vérification des papiers (agent IA) : résultat de l'analyse et décision du négociant. Les images ne sont pas conservées.

create table if not exists public.auto_client_invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null check (kind in ('acquereur','deposant','flotte')),
  ref_id uuid not null,              -- auto_sales.id (acquéreur), auto_consignments.id (déposant), auto_parties.id (flotte)
  client_name text not null default '',
  client_email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.auto_client_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null check (kind in ('acquereur','deposant','flotte')),
  ref_id uuid not null,
  client_name text not null default '',
  revoked_at timestamptz,
  paid_until timestamptz,
  payment_claimed_at timestamptz,
  paid_via text check (paid_via in ('stripe','manuel')),
  created_at timestamptz not null default now(),
  unique (user_id, kind, ref_id)
);

create table if not exists public.auto_vip_billing (
  company_id uuid primary key references public.companies(id) on delete cascade,
  payment_url text not null default '',
  price_cents integer not null default 4900 check (price_cents >= 0 and price_cents <= 100000),
  updated_at timestamptz not null default now()
);

create table if not exists public.auto_doc_checks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  vehicle_id uuid references public.auto_vehicles(id) on delete set null,
  party_id uuid references public.auto_parties(id) on delete set null,
  label text not null default '',
  doc_kinds text[] not null default '{}',
  risk text not null default 'Faible' check (risk in ('Faible','Moyen','Élevé')),
  score integer not null default 0 check (score between 0 and 100),
  findings jsonb not null default '[]'::jsonb,
  extracted jsonb not null default '{}'::jsonb,
  decision text not null default 'À décider' check (decision in ('À décider','Vérifié','Refusé')),
  decided_by uuid,
  decided_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now()
);

-- Invitations et comptes : uniquement côté serveur (contrôle d'accès fait par le serveur avant chaque lecture/écriture).
alter table public.auto_client_invites enable row level security;
alter table public.auto_client_accounts enable row level security;
revoke all on public.auto_client_invites from anon, authenticated;
revoke all on public.auto_client_accounts from anon, authenticated;
grant all on public.auto_client_invites to service_role;
grant all on public.auto_client_accounts to service_role;
create index if not exists auto_client_invites_company_idx on public.auto_client_invites(company_id);
create index if not exists auto_client_accounts_company_idx on public.auto_client_accounts(company_id);
create index if not exists auto_client_accounts_user_idx on public.auto_client_accounts(user_id);

-- Réglages de paiement et vérifications : visibles par l'équipe du négoce.
do $$
declare t text;
begin
  foreach t in array array['auto_vip_billing','auto_doc_checks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t||'_tenant', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_access_company(company_id, ''immo'')) with check (public.can_access_company(company_id, ''immo''))', t||'_tenant', t);
  end loop;
end $$;
create index if not exists auto_doc_checks_company_idx on public.auto_doc_checks(company_id);

-- Une vérification ne peut viser qu'un véhicule ou un tiers du même négoce.
create or replace function public.auto_doc_check_same_company() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.vehicle_id is not null and not exists (select 1 from public.auto_vehicles where id = new.vehicle_id and company_id = new.company_id) then
    raise exception 'Véhicule inconnu pour cette entreprise.'; end if;
  if new.party_id is not null and not exists (select 1 from public.auto_parties where id = new.party_id and company_id = new.company_id) then
    raise exception 'Tiers inconnu pour cette entreprise.'; end if;
  return new;
end $$;
drop trigger if exists auto_doc_checks_same_company on public.auto_doc_checks;
create trigger auto_doc_checks_same_company before insert or update on public.auto_doc_checks
  for each row execute function public.auto_doc_check_same_company();
