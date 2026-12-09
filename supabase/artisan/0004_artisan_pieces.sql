-- Mes bougies & fondants : chaque pièce d'un coffret avec son parfum et son moule.
create table public.art_pieces (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  product_id uuid references public.art_products(id) on delete set null,   -- coffret qui la contient
  kind text not null default 'Bougie' check (kind in ('Bougie','Fondant','Autre')),
  name text not null,
  scent text not null default '',                                          -- odeur
  material_id uuid references public.art_materials(id) on delete set null, -- parfum du stock
  sds_id uuid references public.art_sds(id) on delete set null,
  scent_rate numeric(5,2) check (scent_rate is null or (scent_rate >= 0 and scent_rate <= 20)),  -- % de parfum
  mold text not null default '',                                           -- moule
  mold_volume_ml numeric(8,1) check (mold_volume_ml is null or mold_volume_ml > 0),
  per_box integer not null default 1 check (per_box > 0),                  -- nombre dans un coffret
  color text not null default '',
  wick text not null default '',
  on_sale boolean not null default true,
  notes text not null default '',
  created_at timestamptz not null default now()
);
create or replace function public.art_piece_sds_company() returns trigger language plpgsql set search_path = public as $$
begin
  if new.sds_id is not null and not exists (select 1 from public.art_sds where id = new.sds_id and company_id = new.company_id) then
    raise exception 'Fiche de sécurité inconnue pour cette entreprise.';
  end if;
  return new;
end $$;
revoke execute on function public.art_piece_sds_company() from public, anon, authenticated;
create trigger art_pieces_company before insert or update on public.art_pieces for each row execute function public.art_same_company();
create trigger art_pieces_sds before insert or update on public.art_pieces for each row execute function public.art_piece_sds_company();
alter table public.art_pieces enable row level security;
revoke all on public.art_pieces from anon;
grant select, insert, update, delete on public.art_pieces to authenticated;
grant all on public.art_pieces to service_role;
create policy art_pieces_tenant on public.art_pieces for all to authenticated
  using (public.can_access_company(company_id, 'immo')) with check (public.can_access_company(company_id, 'immo'));
create index art_pieces_company_idx on public.art_pieces (company_id, product_id);

-- Reprise automatique : une pièce par étiquette CLP déjà saisie (nom, type, coffret, fiche), le parfum vient de la fiche,
-- le moule de la bougie vient de la forme du coffret. Rien n'est écrasé si des pièces existent déjà.
insert into public.art_pieces (company_id, product_id, kind, name, scent, sds_id, scent_rate, mold, notes)
select l.company_id, l.product_id, l.piece_kind,
       regexp_replace(l.piece, '^(Bougie|Fondant)\s+', ''),
       coalesce(s.scent, ''), l.sds_id,
       nullif(regexp_replace(coalesce(s.rate, ''), '[^0-9.,]', '', 'g'), '')::numeric,
       case when l.piece_kind = 'Bougie' then coalesce(p.form, '') else '' end,
       'Repris des étiquettes CLP : complétez le moule et son volume.'
from public.art_labels l
left join public.art_sds s on s.id = l.sds_id
left join public.art_products p on p.id = l.product_id
where l.piece <> '' and l.piece_kind in ('Bougie','Fondant')
  and not exists (select 1 from public.art_pieces x where x.company_id = l.company_id);

-- Bougie : l'odeur complète du coffret. Fondant : le moule lu dans la composition du coffret
-- (« Fondants cœurs : Pivoine, Litchi ; chocolat : Chocolat chaud, Orange » → pivoine = cœurs, orange = chocolat).
update public.art_pieces x set scent = p.main_scent
from public.art_products p
where p.id = x.product_id and x.kind = 'Bougie' and p.main_scent <> '' and x.notes like 'Repris des étiquettes CLP%';
update public.art_pieces x set mold = initcap(trim(regexp_replace(split_part(c.part, ':', 1), '^Fondants?\s*', '', 'i')))
from (
  select a.id, (
    select part from public.art_products p, regexp_split_to_table(p.components, '\s*;\s*') part
    where p.id = a.product_id and position(':' in part) > 0
      and part ilike '%' || split_part(trim(regexp_replace(a.name, '^.*:\s*', '')), ' ', 1) || '%'
    limit 1) as part
  from public.art_pieces a where a.kind = 'Fondant' and a.mold = ''
) c
where c.id = x.id and c.part is not null and x.notes like 'Repris des étiquettes CLP%';
update public.art_pieces set mold = 'Fondant (à préciser)' where kind = 'Fondant' and mold = '' and notes like 'Repris des étiquettes CLP%';
