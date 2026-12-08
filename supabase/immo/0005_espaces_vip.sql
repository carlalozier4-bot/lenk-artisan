-- Espaces VIP immobiliers : lien privé (jeton haché) pour un vendeur, un bailleur ou un acquéreur.
-- Lecture publique uniquement par le serveur, après vérification du jeton (non révoqué, non expiré).
create table if not exists public.immo_vip_links (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null check (kind in ('vendeur','bailleur','acquereur')),
  mandate_id uuid references public.immo_mandates(id) on delete cascade,
  opportunity_id uuid references public.immo_opportunities(id) on delete cascade,
  client_name text not null check (length(trim(client_name)) > 0),
  message text not null default '' check (length(message) <= 2000),
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'acquereur' and opportunity_id is not null) or (kind <> 'acquereur' and mandate_id is not null))
);
alter table public.immo_vip_links enable row level security;
revoke all on public.immo_vip_links from anon;
grant select, insert, update, delete on public.immo_vip_links to authenticated;
drop policy if exists immo_vip_links_tenant on public.immo_vip_links;
create policy immo_vip_links_tenant on public.immo_vip_links for all to authenticated
  using (public.can_access_company(company_id, 'immo')) with check (public.can_access_company(company_id, 'immo'));
create index if not exists immo_vip_links_company_idx on public.immo_vip_links(company_id);
