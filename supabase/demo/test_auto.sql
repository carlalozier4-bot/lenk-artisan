-- Données d'EXEMPLE fictives pour LENK OS Automobile, reprises du classeur « LENK OS ERP — Négoce Automobile & VO ».
-- Remplacer __COMPANY__ par l'identifiant de l'entreprise cible. Sans effet si l'entreprise a déjà des véhicules.
-- Toutes les lignes portent « [Exemple] » dans les remarques : elles se suppriment depuis l'application.
do $$
declare
  c uuid := '__COMPANY__';
  p record;
  v uuid;
  ids jsonb := '{}'::jsonb;
  vid jsonb := '{}'::jsonb;
begin
  if exists (select 1 from public.auto_vehicles where company_id = c) then
    raise notice 'Des véhicules existent déjà : aucun exemple ajouté.';
    return;
  end if;

  insert into public.auto_settings (company_id) values (c) on conflict (company_id) do nothing;

  -- Tiers (identités fictives, justificatifs marqués EXEMPLE).
  for p in select * from (values
    ('martin','Cédant particulier','Martin Thomas','Particulier','CNI n° EXEMPLE-001','Orléans (45)'),
    ('garage_centre','Fournisseur pro','SARL Garage du Centre','Professionnel','SIRET EXEMPLE-002','Orléans (45)'),
    ('dubois','Cédant particulier','Dubois Claire','Particulier','CNI n° EXEMPLE-003','Blois (41)'),
    ('bca','Fournisseur pro','BCA Enchères Auto','Professionnel','SIRET EXEMPLE-004','Paris (75)'),
    ('rousseau','Cédant particulier','Rousseau Eric','Particulier','CNI n° EXEMPLE-005','Tours (37)'),
    ('leroux','Cédant particulier','Leroux David','Particulier','CNI n° EXEMPLE-006','Orléans (45)'),
    ('alcopa','Fournisseur pro','Alcopa Auction','Professionnel','SIRET EXEMPLE-007','Lyon (69)'),
    ('girard','Cédant particulier','Girard Patrick','Particulier','CNI n° EXEMPLE-008','Olivet (45)'),
    ('laurent','Acquéreur VO','Laurent Michel','Particulier','CNI n° EXEMPLE-009','Orléans (45)'),
    ('bernard','Acquéreur VO','Sophie Bernard','Particulier','CNI n° EXEMPLE-010','Tours (37)'),
    ('petit','Acquéreur VO','Alexandre Petit','Professionnel','SIRET EXEMPLE-011','Blois (41)'),
    ('moreau','Acquéreur VO','Julie Moreau','Particulier','CNI n° EXEMPLE-012','Olivet (45)'),
    ('autosecu','Prestataire atelier','Auto Sécurité Orléans','Professionnel','SIRET EXEMPLE-013','Orléans (45)'),
    ('garage_central','Prestataire atelier','Garage Central','Professionnel','SIRET EXEMPLE-014','Orléans (45)'),
    ('clean','Prestataire atelier','Clean Auto 45','Professionnel','SIRET EXEMPLE-015','Orléans (45)')
  ) as t(k, relation, name, legal, doc, city) loop
    insert into public.auto_parties (company_id, relation, name, legal_status, id_document, city, notes)
    values (c, p.relation, p.name, p.legal, p.doc, p.city, '[Exemple]') returning id into v;
    ids := ids || jsonb_build_object(p.k, v);
  end loop;

  -- Livre de police (8 véhicules du classeur ; VIN fictifs valides).
  for p in select * from (values
    ('v1','Achat VO','2026-09-02','FJ-842-EK','VF1RJA00568912345','Renault','Clio V','1.0 TCe 100 Intens','2020-03-15',58000,'Essence','Manuelle','Particulier (CtoB)','martin','Virement bancaire',9800,12900,'2026-09-04'),
    ('v2','Achat VO','2026-09-15','GK-119-TZ','VF3UH9HP0LJ543210','Peugeot','208 II','1.2 PureTech 100 Allure','2021-02-10',46500,'Essence','Manuelle','Concessionnaire / BtoB','garage_centre','Virement bancaire',11200,14400,'2026-09-18'),
    ('v3','Achat VO','2026-10-01','EN-603-PM','WVWZZZAUZJP192837','Volkswagen','Golf 7','1.6 TDI 115 Confortline','2019-06-20',89000,'Diesel','Manuelle','Particulier (CtoB)','dubois','Chèque de banque',10500,13700,'2026-10-03'),
    ('v4','Achat VO','2026-10-10','FN-284-XB','VF7SXHMZ6JT847291','Citroën','C3 III','1.2 PureTech 83 Shine','2020-05-05',52000,'Essence','Manuelle','Enchères pro (BCA / Alcopa)','bca','Virement bancaire',8100,10900,'2026-10-12'),
    ('v5','Achat VO','2026-10-18','FM-931-QC','VNKKD3D320A746352','Toyota','Yaris IV','116h Dynamic Business','2021-04-12',39000,'Hybride','Automatique','Particulier (CtoB)','rousseau','Virement bancaire',13400,15900,'2026-10-20'),
    ('v6','Reprise VO','2026-10-25','GG-471-LH','VF1RJB00269384721','Renault','Captur II','1.3 TCe 130 Intens EDC','2020-11-30',61000,'Essence','Automatique','Reprise client','leroux','Virement bancaire',12900,15400,'2026-10-27'),
    ('v7','Achat VO','2026-11-02','GL-582-WR','VF3MCYHZJLS849301','Peugeot','3008 II','1.5 BlueHDi 130 Allure EAT8','2021-01-18',74000,'Diesel','Automatique','Enchères pro (BCA / Alcopa)','alcopa','Virement bancaire',16800,19800,null),
    ('v8','Achat VO','2026-11-08','GH-320-KP','WAUZZZ8V9KA109283','Audi','A3 Sportback','35 TDI 150 S-Line S tronic','2019-09-09',82000,'Diesel','Automatique','Particulier (CtoB)','girard','Virement bancaire',17500,20900,'2026-11-09')
  ) as t(k, kind, entry, plate, vin, make, model, version, mec, km, energy, gearbox, channel, supplier, pay, price, asking, ct) loop
    insert into public.auto_vehicles (company_id, entry_kind, entry_date, plate, vin, make, model, version, first_registration, mileage, energy, gearbox,
      source_channel, supplier_id, supplier_identity, purchase_payment, purchase_price, asking_price, ct_date, status, notes)
    values (c, p.kind, p.entry::date, p.plate, p.vin, p.make, p.model, p.version, p.mec::date, p.km, p.energy, p.gearbox, p.channel,
      (ids ->> p.supplier)::uuid,
      (select name || ' (' || id_document || ')' from public.auto_parties where id = (ids ->> p.supplier)::uuid),
      p.pay, p.price, p.asking, p.ct::date,
      case when p.k = 'v7' then 'En préparation atelier' else 'En stock - Dispo' end, '[Exemple]')
    returning id into v;
    vid := vid || jsonb_build_object(p.k, v);
  end loop;

  -- Frais & atelier (le coût de revient se met à jour seul).
  insert into public.auto_costs (company_id, done_on, vehicle_id, kind, provider, supplier_invoice, amount_ttc, payment_status, details)
  select c, d::date, (vid ->> k)::uuid, kind, provider, inv, amt, st, '[Exemple] ' || det from (values
    ('2026-09-04','v1','Contrôle technique (CT)','Auto Sécurité Orléans','FAC-CT-4819',75,'Payé','CT périodique vierge'),
    ('2026-09-06','v1','Vidange & révision mécanique','Garage Central','FC-2026-881',250,'Payé','Vidange 5W30 + filtres huile et habitacle'),
    ('2026-09-08','v1','Nettoyage & valeting pro','Clean Auto 45','CL-1092',125,'Payé','Nettoyage complet intérieur / extérieur'),
    ('2026-09-18','v2','Contrôle technique (CT)','Auto Sécurité Orléans','FAC-CT-4901',75,'Payé','CT périodique'),
    ('2026-09-20','v2','Pneumatiques (train AV/AR)','Garage Central','FC-2026-912',305,'Payé','2 pneus avant'),
    ('2026-10-03','v3','Contrôle technique (CT)','Auto Sécurité Orléans','FAC-CT-5012',75,'Payé','CT périodique'),
    ('2026-10-05','v3','Distribution (courroie / pompe)','Garage Central','FC-2026-955',545,'Payé','Kit distribution + pompe à eau'),
    ('2026-10-12','v4','Contrôle technique (CT)','Auto Sécurité Orléans','FAC-CT-5100',75,'Payé','CT périodique'),
    ('2026-10-14','v4','Carrosserie & peinture','Garage Central','FC-2026-978',245,'Payé','Retouche pare-chocs arrière'),
    ('2026-11-05','v7','Freinage (plaquettes / disques)','Garage Central','FC-2026-1021',390,'À payer','Disques et plaquettes avant'),
    ('2026-11-06','v7','Nettoyage & valeting pro','Clean Auto 45','CL-1188',250,'À payer','Préparation esthétique complète')
  ) as t(d, k, kind, provider, inv, amt, st, det);

  -- Ventes : trois ventes payées et un acompte (le livre de police passe en vendu / réservé).
  insert into public.auto_sales (company_id, sold_on, op_type, vehicle_id, buyer_id, buyer_name, vehicle_price, siv_fee, deposit, payment_mode, warranty, status, notes)
  select c, d::date, op, (vid ->> k)::uuid, (ids ->> b)::uuid, bn, price, 90, dep, pay, w, st, '[Exemple]' from (values
    ('2026-10-05','Vente VO','v1','laurent','Laurent Michel (Orléans)',12400,0,'Virement bancaire','Garantie Légale 3 mois (M/B)','Payée'),
    ('2026-10-22','Vente VO','v2','bernard','Sophie Bernard (Tours)',13900,0,'Virement bancaire','Extension 6 mois (M/B/Pont)','Payée'),
    ('2026-11-04','Vente VO','v3','petit','Alexandre Petit (Blois)',13200,0,'Chèque de banque','Extension 12 mois Complète','Payée'),
    ('2026-11-18','Acompte réservation','v4','moreau','Julie Moreau (Olivet)',10500,1000,'Virement instantané','Garantie Légale 3 mois (M/B)','Acompte reçu')
  ) as t(d, op, k, b, bn, price, dep, pay, w, st);

  -- Garanties ouvertes avec les ventes payées.
  insert into public.auto_warranties (company_id, vehicle_id, kind, starts_on, months, claim_notes)
  select c, (vid ->> k)::uuid, w, d::date, m, '[Exemple]' from (values
    ('v1','Garantie Légale 3 mois (M/B)','2026-10-05',3),
    ('v2','Extension 6 mois (M/B/Pont)','2026-10-22',6),
    ('v3','Extension 12 mois Complète','2026-11-04',12)
  ) as t(k, w, d, m);

  -- Démarches SIV : déclarations d'achat faites sauf la dernière ; changements de titulaire des véhicules vendus.
  update public.auto_siv set done_on = due_on - 10, status = 'Validée', ants_ref = 'DA-EXEMPLE', notes = '[Exemple]'
  where company_id = c and kind = 'Déclaration d''achat (DA)' and vehicle_id <> (vid ->> 'v7')::uuid;
  update public.auto_siv set status = 'En cours', notes = '[Exemple]' where company_id = c and vehicle_id = (vid ->> 'v7')::uuid;
  insert into public.auto_siv (company_id, vehicle_id, kind, done_on, status, ants_ref, notes)
  select c, (vid ->> k)::uuid, 'Changement de titulaire (carte grise)', d::date, 'Validée', 'CG-EXEMPLE', '[Exemple]' from (values
    ('v1','2026-10-08'), ('v2','2026-10-25'), ('v3','2026-11-07')
  ) as t(k, d);
  insert into public.auto_siv (company_id, vehicle_id, kind, status, notes) values (c, (vid ->> 'v4')::uuid, 'Changement de titulaire (carte grise)', 'À faire', '[Exemple]');
end $$;
