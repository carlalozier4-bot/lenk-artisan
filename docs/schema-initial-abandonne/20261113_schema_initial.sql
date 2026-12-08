-- LENK OS : schéma initial (appliqué sur le projet Supabase « lenk-os », région eu-west-3)
-- Principe : une base unique, une entreprise = un espace isolé par RLS (row level security).

create schema if not exists private;

create type public.regime_tva as enum ('franchise','assujetti');
create type public.type_client as enum ('particulier','professionnel');
create type public.role_membre as enum ('proprietaire','admin','membre');
create type public.statut_devis as enum ('brouillon','envoye','signe','refuse','expire');
create type public.type_facture as enum ('acompte','situation','solde','directe','avoir');
create type public.statut_facture as enum ('brouillon','emise','payee','annulee');
create type public.niveau_relance as enum ('rappel','relance_ferme','mise_en_demeure');
create type public.statut_relance as enum ('brouillon','validee','envoyee','confirmee');

create table public.entreprises (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  forme_juridique text,
  siret text,
  adresse text,
  code_postal text,
  ville text,
  email text,
  telephone text,
  decennale_assureur text,
  decennale_police text,
  qualibat text,
  date_debut_activite date,
  created_at timestamptz not null default now()
);

create table public.membres (
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.role_membre not null default 'membre',
  created_at timestamptz not null default now(),
  primary key (entreprise_id, user_id)
);
create index membres_user_idx on public.membres(user_id);

create function private.est_membre(p_entreprise uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membres m
    where m.entreprise_id = p_entreprise and m.user_id = (select auth.uid())
  )
$$;

create function private.est_proprietaire(p_entreprise uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.membres m
    where m.entreprise_id = p_entreprise and m.user_id = (select auth.uid())
      and m.role = 'proprietaire'
  )
$$;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

grant usage on schema private to authenticated;
grant execute on function private.est_membre(uuid), private.est_proprietaire(uuid) to authenticated;

-- Régime fiscal daté : l'entreprise peut évoluer (franchise -> TVA, micro -> réel) sans toucher à l'historique.
create table public.regimes_fiscaux (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  date_effet date not null,
  regime_tva public.regime_tva not null,
  micro_entreprise boolean not null default false,
  versement_liberatoire boolean not null default false,
  acre boolean not null default false,
  created_at timestamptz not null default now(),
  unique (entreprise_id, date_effet)
);

-- Règles fiscales versionnées, gérées par l'éditeur pour tous les clients.
create table public.regles_fiscales (
  code text not null,
  valeur numeric not null,
  unite text not null default 'EUR',
  date_effet date not null,
  date_fin date,
  source text,
  primary key (code, date_effet)
);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  type public.type_client not null default 'particulier',
  nom text not null,
  prenom text,
  email text,
  telephone text,
  adresse text,
  code_postal text,
  ville text,
  siret text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, entreprise_id)
);
create index clients_entreprise_idx on public.clients(entreprise_id);

create table public.chantiers (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  client_id uuid not null,
  code text not null,
  nom text not null,
  adresse text,
  code_postal text,
  ville text,
  corps_etat text,
  statut text not null default 'devis' check (statut in ('devis','actif','termine','annule')),
  budget_ht numeric(12,2),
  date_debut date,
  date_fin_prevue date,
  created_at timestamptz not null default now(),
  unique (id, entreprise_id),
  unique (entreprise_id, code),
  foreign key (client_id, entreprise_id) references public.clients(id, entreprise_id)
);
create index chantiers_entreprise_idx on public.chantiers(entreprise_id);
create index chantiers_client_idx on public.chantiers(client_id);

create table public.ouvrages (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  reference text,
  lot text,
  designation text not null,
  unite text not null,
  prix_unitaire_ht numeric(12,2) not null default 0,
  dtu text,
  created_at timestamptz not null default now()
);
create index ouvrages_entreprise_idx on public.ouvrages(entreprise_id);

create table public.devis (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  client_id uuid not null,
  chantier_id uuid,
  numero text not null,
  statut public.statut_devis not null default 'brouillon',
  date_emission date not null default current_date,
  validite_jours int not null default 60,
  acompte_pourcent numeric(5,2) not null default 30,
  regime_tva public.regime_tva not null,
  mention_legale text,
  total_ht numeric(12,2) not null default 0,
  total_tva numeric(12,2) not null default 0,
  total_ttc numeric(12,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, entreprise_id),
  unique (entreprise_id, numero),
  foreign key (client_id, entreprise_id) references public.clients(id, entreprise_id),
  foreign key (chantier_id, entreprise_id) references public.chantiers(id, entreprise_id)
);
create index devis_entreprise_idx on public.devis(entreprise_id);
create index devis_client_idx on public.devis(client_id);
create index devis_chantier_idx on public.devis(chantier_id);

create table public.devis_lignes (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  devis_id uuid not null,
  position int not null default 0,
  lot text,
  reference text,
  designation text not null,
  unite text,
  quantite numeric(12,3) not null default 0,
  prix_unitaire_ht numeric(12,2) not null default 0,
  taux_tva numeric(5,2) not null default 0,
  total_ht numeric(12,2) generated always as (round(quantite * prix_unitaire_ht, 2)) stored,
  foreign key (devis_id, entreprise_id) references public.devis(id, entreprise_id) on delete cascade
);
create index devis_lignes_devis_idx on public.devis_lignes(devis_id);
create index devis_lignes_entreprise_idx on public.devis_lignes(entreprise_id);

create table public.factures (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  client_id uuid not null,
  chantier_id uuid,
  devis_id uuid,
  numero text,
  type public.type_facture not null default 'directe',
  statut public.statut_facture not null default 'brouillon',
  date_emission date,
  date_echeance date,
  avancement_pourcent numeric(5,2),
  montant_marche_ht numeric(12,2),
  regime_tva public.regime_tva not null,
  mention_legale text,
  autoliquidation boolean not null default false,
  total_ht numeric(12,2) not null default 0,
  total_tva numeric(12,2) not null default 0,
  total_ttc numeric(12,2) not null default 0,
  retenue_garantie_pourcent numeric(5,2) not null default 0,
  retenue_garantie_montant numeric(12,2) not null default 0,
  net_a_payer numeric(12,2) not null default 0,
  abby_id text,
  abby_statut text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, entreprise_id),
  unique (entreprise_id, numero),
  check (statut = 'brouillon' or (numero is not null and date_emission is not null)),
  foreign key (client_id, entreprise_id) references public.clients(id, entreprise_id),
  foreign key (chantier_id, entreprise_id) references public.chantiers(id, entreprise_id),
  foreign key (devis_id, entreprise_id) references public.devis(id, entreprise_id)
);
create index factures_entreprise_idx on public.factures(entreprise_id);
create index factures_client_idx on public.factures(client_id);
create index factures_chantier_idx on public.factures(chantier_id);
create index factures_devis_idx on public.factures(devis_id);

create table public.facture_lignes (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  facture_id uuid not null,
  position int not null default 0,
  lot text,
  reference text,
  designation text not null,
  unite text,
  quantite numeric(12,3) not null default 0,
  prix_unitaire_ht numeric(12,2) not null default 0,
  taux_tva numeric(5,2) not null default 0,
  total_ht numeric(12,2) generated always as (round(quantite * prix_unitaire_ht, 2)) stored,
  foreign key (facture_id, entreprise_id) references public.factures(id, entreprise_id) on delete cascade
);
create index facture_lignes_facture_idx on public.facture_lignes(facture_id);
create index facture_lignes_entreprise_idx on public.facture_lignes(entreprise_id);

create table public.encaissements (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  facture_id uuid not null,
  date_encaissement date not null default current_date,
  montant numeric(12,2) not null check (montant > 0),
  mode text,
  created_at timestamptz not null default now(),
  foreign key (facture_id, entreprise_id) references public.factures(id, entreprise_id) on delete cascade
);
create index encaissements_facture_idx on public.encaissements(facture_id);
create index encaissements_entreprise_idx on public.encaissements(entreprise_id);

create table public.relances (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  facture_id uuid not null,
  niveau public.niveau_relance not null,
  canal text not null check (canal in ('email','recommande')),
  statut public.statut_relance not null default 'brouillon',
  objet text,
  contenu text,
  indemnite_forfaitaire boolean not null default false,
  valide_le timestamptz,
  envoye_le timestamptz,
  confirme_le timestamptz,
  created_at timestamptz not null default now(),
  foreign key (facture_id, entreprise_id) references public.factures(id, entreprise_id) on delete cascade
);
create index relances_facture_idx on public.relances(facture_id);
create index relances_entreprise_idx on public.relances(entreprise_id);

create trigger clients_touch before update on public.clients for each row execute function private.touch_updated_at();
create trigger devis_touch before update on public.devis for each row execute function private.touch_updated_at();
create trigger factures_touch before update on public.factures for each row execute function private.touch_updated_at();

-- Sécurité : chaque entreprise ne voit que ses données
alter table public.entreprises enable row level security;
alter table public.membres enable row level security;
alter table public.regles_fiscales enable row level security;

create policy "entreprise_lecture" on public.entreprises for select to authenticated
  using ((select private.est_membre(id)));
create policy "entreprise_modification" on public.entreprises for update to authenticated
  using ((select private.est_proprietaire(id))) with check ((select private.est_proprietaire(id)));

create policy "membres_lecture" on public.membres for select to authenticated
  using ((select private.est_membre(entreprise_id)));
create policy "membres_gestion" on public.membres for all to authenticated
  using ((select private.est_proprietaire(entreprise_id)))
  with check ((select private.est_proprietaire(entreprise_id)));

create policy "regles_lecture" on public.regles_fiscales for select to authenticated using (true);

do $$
declare t text;
begin
  foreach t in array array['regimes_fiscaux','clients','chantiers','ouvrages','devis','devis_lignes','factures','facture_lignes','encaissements','relances'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "membres_acces" on public.%I for all to authenticated using ((select private.est_membre(entreprise_id))) with check ((select private.est_membre(entreprise_id)))', t);
  end loop;
end $$;

-- Création d'une entreprise avec son propriétaire, en une seule opération
create function public.creer_entreprise(p_nom text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'authentification requise'; end if;
  insert into public.entreprises(nom) values (p_nom) returning id into v_id;
  insert into public.membres(entreprise_id, user_id, role) values (v_id, auth.uid(), 'proprietaire');
  return v_id;
end $$;
revoke all on function public.creer_entreprise(text) from public, anon;
grant execute on function public.creer_entreprise(text) to authenticated;

-- Suivi du chiffre d'affaires (base des alertes de seuil).
-- À valider avec un comptable : facturé ou encaissé selon le seuil concerné.
create view public.v_ca_facture_annuel with (security_invoker = true) as
select entreprise_id,
       extract(year from date_emission)::int as annee,
       sum(case when type = 'avoir' then -total_ht else total_ht end) as ca_facture_ht
from public.factures
where statut in ('emise','payee')
group by entreprise_id, extract(year from date_emission);

create view public.v_ca_encaisse_annuel with (security_invoker = true) as
select e.entreprise_id,
       extract(year from e.date_encaissement)::int as annee,
       sum(e.montant) as encaisse_ttc
from public.encaissements e
group by e.entreprise_id, extract(year from e.date_encaissement);

-- Règles fiscales vérifiées (sources indiquées), mises à jour par l'éditeur
insert into public.regles_fiscales (code, valeur, unite, date_effet, date_fin, source) values
  ('seuil_franchise_tva_services', 37500, 'EUR', '2026-01-01', null, 'LégiFiscal 27/02/2026 ; Abby 09/11/2026'),
  ('seuil_franchise_tva_services_majore', 41250, 'EUR', '2026-01-01', null, 'LégiFiscal 27/02/2026 ; Abby 09/11/2026'),
  ('plafond_micro_services', 83600, 'EUR', '2026-01-01', '2028-12-31', 'LégiFiscal 27/02/2026');
