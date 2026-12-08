-- Socle LENK OS, migration 20261113095358 (metier_devis_factures), copiée depuis l'historique de la base BTP.
create table private.compteurs (
  entreprise_id uuid not null references public.entreprises(id) on delete cascade,
  type text not null,
  annee int not null,
  dernier int not null default 0,
  primary key (entreprise_id, type, annee)
);
alter table private.compteurs enable row level security;

create function private.prochain_numero(p_entreprise uuid, p_type text, p_annee int) returns int
language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  insert into private.compteurs(entreprise_id, type, annee, dernier)
  values (p_entreprise, p_type, p_annee, 1)
  on conflict (entreprise_id, type, annee)
  do update set dernier = private.compteurs.dernier + 1
  returning dernier into v;
  return v;
end $$;
revoke all on function private.prochain_numero(uuid, text, int) from public, anon, authenticated;

create function private.regime_a_date(p_entreprise uuid, p_date date) returns public.regime_tva
language sql stable security definer set search_path = '' as $$
  select r.regime_tva from public.regimes_fiscaux r
  where r.entreprise_id = p_entreprise and r.date_effet <= p_date
  order by r.date_effet desc limit 1
$$;
revoke all on function private.regime_a_date(uuid, date) from public, anon;
grant execute on function private.regime_a_date(uuid, date) to authenticated;

create function private.mention_tva(p_regime public.regime_tva, p_autoliquidation boolean) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_regime = 'franchise' then 'TVA non applicable, art. 293 B du CGI'
    when p_autoliquidation then 'Autoliquidation : TVA due par le preneur, art. 283-2 nonies du CGI'
    else null end
$$;

create function private.devis_avant_ecriture() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_regime public.regime_tva;
begin
  if tg_op = 'INSERT' then
    v_regime := private.regime_a_date(new.entreprise_id, coalesce(new.date_emission, current_date));
    if v_regime is null then
      raise exception 'Aucun régime fiscal défini pour cette entreprise à cette date';
    end if;
    new.regime_tva := v_regime;
    new.mention_legale := private.mention_tva(v_regime, false);
    if new.numero is null or new.numero = '' then
      new.numero := 'DEV-' || extract(year from coalesce(new.date_emission, current_date))::int || '-'
        || lpad(private.prochain_numero(new.entreprise_id, 'DEV',
             extract(year from coalesce(new.date_emission, current_date))::int)::text, 3, '0');
    end if;
  else
    new.regime_tva := old.regime_tva;
    new.numero := old.numero;
    new.entreprise_id := old.entreprise_id;
  end if;
  select coalesce(sum(l.total_ht), 0),
         coalesce(sum(round(l.total_ht * l.taux_tva / 100, 2)), 0)
    into new.total_ht, new.total_tva
    from public.devis_lignes l where l.devis_id = new.id;
  new.total_ttc := new.total_ht + new.total_tva;
  return new;
end $$;

create trigger devis_avant_ecriture before insert or update on public.devis
  for each row execute function private.devis_avant_ecriture();

create function private.devis_ligne_avant() returns trigger
language plpgsql set search_path = '' as $$
declare v_regime public.regime_tva;
begin
  select d.regime_tva into v_regime from public.devis d where d.id = new.devis_id;
  if v_regime = 'franchise' then new.taux_tva := 0; end if;
  return new;
end $$;
create trigger devis_ligne_avant before insert or update on public.devis_lignes
  for each row execute function private.devis_ligne_avant();

create function private.devis_ligne_apres() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.devis set updated_at = now()
  where id = coalesce(new.devis_id, old.devis_id);
  return null;
end $$;
create trigger devis_ligne_apres after insert or update or delete on public.devis_lignes
  for each row execute function private.devis_ligne_apres();

create function private.facture_avant_ecriture() returns trigger
language plpgsql set search_path = '' as $$
declare v_regime public.regime_tva;
begin
  if tg_op = 'DELETE' then
    if old.statut <> 'brouillon' then
      raise exception 'Une facture émise ne peut pas être supprimée : établissez un avoir';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and old.statut <> 'brouillon' then
    if (to_jsonb(new) - array['statut','abby_id','abby_statut','updated_at'])
       is distinct from (to_jsonb(old) - array['statut','abby_id','abby_statut','updated_at']) then
      raise exception 'Facture % émise : elle ne peut plus être modifiée, établissez un avoir', old.numero;
    end if;
    if new.statut not in ('emise','payee') then
      raise exception 'Une facture émise ne peut pas revenir en brouillon ni être annulée : établissez un avoir';
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.statut <> 'brouillon' then
      raise exception 'Une facture se crée en brouillon puis s''émet avec emettre_facture()';
    end if;
    new.numero := null;
    new.date_emission := null;
    v_regime := private.regime_a_date(new.entreprise_id, current_date);
  else
    new.entreprise_id := old.entreprise_id;
    if current_setting('lenk.emission', true) = 'oui' then
      v_regime := new.regime_tva;
    else
      new.numero := null;
      new.date_emission := null;
      if new.statut <> old.statut then
        raise exception 'Pour émettre une facture, utilisez emettre_facture()';
      end if;
      v_regime := private.regime_a_date(new.entreprise_id, current_date);
    end if;
  end if;

  if v_regime is null then
    raise exception 'Aucun régime fiscal défini pour cette entreprise';
  end if;
  new.regime_tva := v_regime;
  if v_regime = 'franchise' then new.autoliquidation := false; end if;
  new.mention_legale := private.mention_tva(v_regime, new.autoliquidation);

  select coalesce(sum(l.total_ht), 0),
         coalesce(sum(round(l.total_ht * l.taux_tva / 100, 2)), 0)
    into new.total_ht, new.total_tva
    from public.facture_lignes l where l.facture_id = new.id;
  if new.autoliquidation or new.regime_tva = 'franchise' then new.total_tva := 0; end if;
  new.total_ttc := new.total_ht + new.total_tva;
  new.retenue_garantie_montant := round(new.total_ttc * coalesce(new.retenue_garantie_pourcent, 0) / 100, 2);
  new.net_a_payer := new.total_ttc - new.retenue_garantie_montant;
  return new;
end $$;

create trigger factures_avant_ecriture before insert or update or delete on public.factures
  for each row execute function private.facture_avant_ecriture();

create function private.facture_ligne_avant() returns trigger
language plpgsql set search_path = '' as $$
declare v_statut public.statut_facture; v_regime public.regime_tva; v_auto boolean;
begin
  select f.statut, f.regime_tva, f.autoliquidation into v_statut, v_regime, v_auto
  from public.factures f where f.id = coalesce(new.facture_id, old.facture_id);
  if v_statut is distinct from 'brouillon' and v_statut is not null then
    raise exception 'Facture émise : ses lignes ne peuvent plus être modifiées';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if v_regime = 'franchise' or v_auto then new.taux_tva := 0; end if;
  return new;
end $$;
create trigger facture_ligne_avant before insert or update or delete on public.facture_lignes
  for each row execute function private.facture_ligne_avant();

create function private.facture_ligne_apres() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.factures set updated_at = now()
  where id = coalesce(new.facture_id, old.facture_id) and statut = 'brouillon';
  return null;
end $$;
create trigger facture_ligne_apres after insert or update or delete on public.facture_lignes
  for each row execute function private.facture_ligne_apres();

create function public.emettre_facture(p_facture uuid, p_echeance_jours int default 30) returns text
language plpgsql security definer set search_path = '' as $$
declare f public.factures; v_regime public.regime_tva; v_annee int; v_prefixe text; v_numero text;
begin
  select * into f from public.factures where id = p_facture for update;
  if not found or not private.est_membre(f.entreprise_id) then
    raise exception 'Facture introuvable';
  end if;
  if f.statut <> 'brouillon' then raise exception 'Cette facture est déjà émise'; end if;
  if not exists (select 1 from public.facture_lignes where facture_id = p_facture) then
    raise exception 'La facture n''a aucune ligne';
  end if;

  v_regime := private.regime_a_date(f.entreprise_id, current_date);
  if v_regime = 'franchise' then
    update public.facture_lignes set taux_tva = 0 where facture_id = p_facture and taux_tva <> 0;
  end if;

  v_annee := extract(year from current_date)::int;
  v_prefixe := case when f.type = 'avoir' then 'AV' else 'FAC' end;
  v_numero := v_prefixe || '-' || v_annee || '-'
    || lpad(private.prochain_numero(f.entreprise_id, v_prefixe, v_annee)::text, 4, '0');

  perform set_config('lenk.emission', 'oui', true);
  update public.factures set
    statut = 'emise',
    numero = v_numero,
    date_emission = current_date,
    date_echeance = coalesce(f.date_echeance, current_date + greatest(p_echeance_jours, 0)),
    regime_tva = v_regime
  where id = p_facture;
  perform set_config('lenk.emission', '', true);
  return v_numero;
end $$;
revoke all on function public.emettre_facture(uuid, int) from public, anon;
grant execute on function public.emettre_facture(uuid, int) to authenticated;

create function public.facture_depuis_devis(
  p_devis uuid, p_type public.type_facture default 'solde', p_pourcent numeric default null
) returns uuid
language plpgsql set search_path = '' as $$
declare d public.devis; v_id uuid; r record; v_pos int := 0;
begin
  select * into d from public.devis where id = p_devis;
  if not found then raise exception 'Devis introuvable'; end if;
  if p_type not in ('acompte','solde','directe') then
    raise exception 'Type de facture non pris en charge depuis un devis';
  end if;

  insert into public.factures(entreprise_id, client_id, chantier_id, devis_id, type, regime_tva, montant_marche_ht)
  values (d.entreprise_id, d.client_id, d.chantier_id, d.id, p_type, d.regime_tva, d.total_ht)
  returning id into v_id;

  if p_type = 'acompte' then
    for r in
      select l.taux_tva, sum(l.total_ht) as ht from public.devis_lignes l
      where l.devis_id = p_devis group by l.taux_tva order by l.taux_tva
    loop
      v_pos := v_pos + 1;
      insert into public.facture_lignes(entreprise_id, facture_id, position, designation, unite, quantite, prix_unitaire_ht, taux_tva)
      values (d.entreprise_id, v_id, v_pos,
        'Acompte de ' || trim(to_char(coalesce(p_pourcent, d.acompte_pourcent), 'FM990D##')) || ' % sur devis ' || d.numero,
        'forfait', 1, round(r.ht * coalesce(p_pourcent, d.acompte_pourcent) / 100, 2), r.taux_tva);
    end loop;
  else
    insert into public.facture_lignes(entreprise_id, facture_id, position, lot, reference, designation, unite, quantite, prix_unitaire_ht, taux_tva)
    select d.entreprise_id, v_id, l.position, l.lot, l.reference, l.designation, l.unite, l.quantite, l.prix_unitaire_ht, l.taux_tva
    from public.devis_lignes l where l.devis_id = p_devis order by l.position;
    select coalesce(max(position), 0) into v_pos from public.facture_lignes where facture_id = v_id;

    if p_type = 'solde' then
      for r in
        select f.numero, fl.taux_tva, sum(fl.total_ht) as ht
        from public.factures f join public.facture_lignes fl on fl.facture_id = f.id
        where f.devis_id = p_devis and f.type = 'acompte' and f.statut in ('emise','payee')
        group by f.numero, fl.taux_tva order by f.numero
      loop
        v_pos := v_pos + 1;
        insert into public.facture_lignes(entreprise_id, facture_id, position, designation, unite, quantite, prix_unitaire_ht, taux_tva)
        values (d.entreprise_id, v_id, v_pos, 'Déduction acompte ' || r.numero, 'forfait', -1, r.ht, r.taux_tva);
      end loop;
    end if;
  end if;
  return v_id;
end $$;
revoke all on function public.facture_depuis_devis(uuid, public.type_facture, numeric) from public, anon;
grant execute on function public.facture_depuis_devis(uuid, public.type_facture, numeric) to authenticated;

create function private.encaissement_apres() returns trigger
language plpgsql set search_path = '' as $$
declare v_id uuid := coalesce(new.facture_id, old.facture_id); v_total numeric; v_net numeric; v_statut public.statut_facture;
begin
  select f.net_a_payer, f.statut into v_net, v_statut from public.factures f where f.id = v_id;
  select coalesce(sum(montant), 0) into v_total from public.encaissements where facture_id = v_id;
  if v_statut = 'emise' and v_total >= v_net then
    update public.factures set statut = 'payee' where id = v_id;
  elsif v_statut = 'payee' and v_total < v_net then
    update public.factures set statut = 'emise' where id = v_id;
  end if;
  return null;
end $$;
create trigger encaissement_apres after insert or update or delete on public.encaissements
  for each row execute function private.encaissement_apres();

create function private.encaissement_avant() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.factures f where f.id = new.facture_id and f.statut in ('emise','payee')) then
    raise exception 'On ne peut encaisser qu''une facture émise';
  end if;
  return new;
end $$;
create trigger encaissement_avant before insert or update on public.encaissements
  for each row execute function private.encaissement_avant();

create view public.v_factures_suivi with (security_invoker = true) as
select f.id, f.entreprise_id, f.client_id, f.chantier_id, f.devis_id, f.numero, f.type, f.statut,
       f.date_emission, f.date_echeance, f.total_ht, f.total_ttc, f.net_a_payer,
       coalesce(e.encaisse, 0) as encaisse,
       case when f.type = 'avoir' then 0 else f.net_a_payer - coalesce(e.encaisse, 0) end as reste_a_payer,
       case when f.statut = 'emise' and f.type <> 'avoir' and f.date_echeance < current_date
            then current_date - f.date_echeance else 0 end as jours_retard
from public.factures f
left join (select facture_id, sum(montant) as encaisse from public.encaissements group by facture_id) e
  on e.facture_id = f.id;

create function public.demarrer_entreprise(
  p_nom text, p_regime public.regime_tva, p_micro boolean default false,
  p_siret text default null, p_date_debut date default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'authentification requise'; end if;
  if coalesce(trim(p_nom), '') = '' then raise exception 'Le nom de l''entreprise est obligatoire'; end if;
  insert into public.entreprises(nom, siret, date_debut_activite)
  values (trim(p_nom), nullif(trim(p_siret), ''), p_date_debut) returning id into v_id;
  insert into public.membres(entreprise_id, user_id, role) values (v_id, auth.uid(), 'proprietaire');
  insert into public.regimes_fiscaux(entreprise_id, date_effet, regime_tva, micro_entreprise)
  values (v_id, coalesce(p_date_debut, date '2000-01-01'), p_regime, p_micro);
  return v_id;
end $$;
revoke all on function public.demarrer_entreprise(text, public.regime_tva, boolean, text, date) from public, anon;
grant execute on function public.demarrer_entreprise(text, public.regime_tva, boolean, text, date) to authenticated;
;
