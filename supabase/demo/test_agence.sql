-- Données de TEST (fictives, reprises du classeur Immobilier) pour l'agence « test lenkos immo ».
-- Toutes les lignes sont marquées « [TEST] » dans un champ texte pour être reconnues et supprimées facilement.
do $$
declare
  c uuid := '84fecc2d-9da5-4cba-a344-0cb3a99a29be';
  n1 uuid; n2 uuid; n3 uuid; n4 uuid;
  m1 uuid; m2 uuid; m3 uuid; m4 uuid; m5 uuid; m6 uuid; m7 uuid; m8 uuid;
  cl1 uuid; cl2 uuid; cl3 uuid;
  r record;
begin
  if exists (select 1 from public.immo_mandates where company_id = c and highlights like '[TEST]%') then
    raise notice 'Données de test déjà présentes'; return;
  end if;

  -- Négociateurs
  insert into public.immo_negotiators(company_id,name,role,retrocession_rate,annual_target,cci_attestation) values (c,'Céline Dubois','Directrice / Directeur d''Agence',0.8,150000,'CPI 4501 2026 000 001 [TEST]') returning id into n1;
  insert into public.immo_negotiators(company_id,name,role,retrocession_rate,annual_target,cci_attestation) values (c,'Hervé Bernard','Conseiller Vente Senior (Salarié)',0.65,120000,'Attestation CCI n° 0102 [TEST]') returning id into n2;
  insert into public.immo_negotiators(company_id,name,role,retrocession_rate,annual_target,cci_attestation) values (c,'Sophie Martin','Agent Commercial Indépendant (RSAC)',0.6,100000,'RSAC Orléans [TEST]') returning id into n3;
  insert into public.immo_negotiators(company_id,name,role,retrocession_rate,annual_target,cci_attestation) values (c,'Lucas Morel','Négociateur Junior (Alternant)',0.5,80000,'Attestation CCI n° 0104 [TEST]') returning id into n4;

  -- Barème d'honoraires TTC (exemple à remplacer par votre barème réel)
  insert into public.immo_fee_scale(company_id,operation,min_price,max_price,rate_ttc,fixed_ttc,label) values
    (c,'vente',0,100000,null,6000,'[TEST] Forfait jusqu''à 100 000 €'),
    (c,'vente',100000,200000,0.065,null,'[TEST] 6,5 % de 100 000 à 200 000 €'),
    (c,'vente',200000,400000,0.055,null,'[TEST] 5,5 % de 200 000 à 400 000 €'),
    (c,'vente',400000,null,0.05,null,'[TEST] 5 % au-delà de 400 000 €'),
    (c,'location',0,null,0.1,null,'[TEST] 10 % du loyer annuel');

  -- Clients vendeurs & acquéreurs
  insert into public.clients(company_id,name,first_name,phone,email,city,address,notes,client_type,material_markup) values (c,'Durand','Famille','06 12 34 56 01','durand@exemple.test','Orléans','12 rue de la Gare','[TEST] Vendeur — maison 145 m²','particulier',0) returning id into cl1;
  insert into public.clients(company_id,name,first_name,phone,email,city,notes,client_type,material_markup) values (c,'Dupont','Marc','06 12 34 56 02','dupont@exemple.test','Orléans','[TEST] Vendeur — appartement T3 Martroi','particulier',0) returning id into cl2;
  insert into public.clients(company_id,name,first_name,phone,email,city,notes,client_type,material_markup) values (c,'Lefebvre','Claire','06 12 34 56 03','lefebvre@exemple.test','Saint-Jean-le-Blanc','[TEST] Vendeuse — maison individuelle','particulier',0) returning id into cl3;
  insert into public.clients(company_id,name,first_name,phone,email,city,notes,client_type,material_markup) values
    (c,'Girard','Benoît','06 12 34 56 04','girard@exemple.test','Orléans','[TEST] Acquéreur — budget 380 000 €, financement validé','particulier',0),
    (c,'Renard','Camille','06 12 34 56 05','renard@exemple.test','Saran','[TEST] Acquéreuse — maison avec jardin, budget 320 000 €','particulier',0),
    (c,'Leroy','Julien et Émilie','06 12 34 56 06','leroy@exemple.test','Olivet','[TEST] Acquéreurs — propriété de caractère, budget 800 000 €','particulier',0);

  -- Mandats (honoraires calculés par la base)
  insert into public.immo_mandates(company_id,ref,taken_on,mandate_type,property_type,city,address,surface,rooms,negotiator_id,seller_client_id,seller_name,net_price,fee_rate_ttc,dpe_class,status,expires_on,highlights) values
   (c,'MND-2026-001',current_date-120,'Mandat Exclusif','Maison Individuelle / Villa','Orléans','12 rue de la Gare',145,6,n2,cl1,'Famille Durand',380000,0.05,'C','6. Facturé & Encaissé',current_date-30,'[TEST] Jardin 600 m², piscine, garage double') returning id into m1;
  insert into public.immo_mandates(company_id,ref,taken_on,mandate_type,property_type,city,address,surface,rooms,negotiator_id,seller_client_id,seller_name,net_price,fee_rate_ttc,dpe_class,status,expires_on,highlights) values
   (c,'MND-2026-002',current_date-75,'Mandat Exclusif','Appartement T3/T4+','Orléans Martroi','8 place du Martroi',68,3,n3,cl2,'M. Marc Dupont',245000,0.06,'D','4. Compromis signé',current_date+15,'[TEST] Balcon, vue place du Martroi, ascenseur') returning id into m2;
  insert into public.immo_mandates(company_id,ref,taken_on,mandate_type,property_type,city,surface,rooms,negotiator_id,seller_name,net_price,fee_rate_ttc,dpe_class,status,expires_on,highlights) values
   (c,'MND-2026-003',current_date-60,'Mandat Simple','Appartement T1/T2','Orléans Dunois',42,2,n4,'Mme Sarah Petit',135000,0.065,'E','2. Mandat Actif / En Vente',current_date+30,'[TEST] Idéal investissement locatif, proche tram') returning id into m3;
  insert into public.immo_mandates(company_id,ref,taken_on,mandate_type,property_type,city,surface,rooms,negotiator_id,seller_name,net_price,fee_rate_ttc,dpe_class,status,expires_on,highlights) values
   (c,'MND-2026-004',current_date-50,'Mandat Exclusif','Propriété de Caractère','Olivet',260,9,n1,'Indivision Morel',750000,0.04,'D','4. Compromis signé',current_date+40,'[TEST] Parc arboré 4 000 m², dépendances') returning id into m4;
  insert into public.immo_mandates(company_id,ref,taken_on,mandate_type,property_type,city,surface,rooms,negotiator_id,seller_client_id,seller_name,net_price,fee_rate_ttc,dpe_class,status,expires_on,highlights) values
   (c,'MND-2026-005',current_date-40,'Mandat Simple','Maison Individuelle / Villa','Saint-Jean-le-Blanc',118,5,n3,cl3,'Mme Claire Lefebvre',290000,0.055,'F','3. Offre d''achat en cours',current_date+50,'[TEST] Plain-pied, travaux d''isolation à prévoir') returning id into m5;
  insert into public.immo_mandates(company_id,ref,taken_on,mandate_type,property_type,city,surface,rooms,negotiator_id,seller_name,net_price,fee_rate_ttc,dpe_class,status,expires_on,highlights) values
   (c,'MND-2026-006',current_date-30,'Mandat Semi-Exclusif','Immeuble de Rapport','Orléans Bourgogne',310,12,n1,'SCI Les Tilleuls',450000,0.05,'D','2. Mandat Actif / En Vente',current_date+60,'[TEST] 5 lots loués, rendement 6,8 %') returning id into m6;
  insert into public.immo_mandates(company_id,ref,taken_on,mandate_type,property_type,city,surface,rooms,negotiator_id,seller_name,net_price,fee_fixed_ttc,dpe_class,status,expires_on,highlights) values
   (c,'MND-2026-007',current_date-20,'Mandat Simple','Parking / Garage / Box','Orléans Centre',15,null,n4,'M. Paul Garnier',28000,6000,'Non soumis','2. Mandat Actif / En Vente',current_date+70,'[TEST] Box fermé, sous-sol sécurisé') returning id into m7;
  insert into public.immo_mandates(company_id,ref,taken_on,mandate_type,property_type,city,surface,rooms,negotiator_id,seller_name,net_price,fee_rate_ttc,dpe_class,status,expires_on,highlights) values
   (c,'MND-2026-008',current_date-10,'Mandat de Location Exclusif','Appartement T3/T4+','Olivet',75,3,n2,'M. et Mme Roux',10800,0.1,'C','2. Mandat Actif / En Vente',current_date+80,'[TEST] Location — loyer 900 €/mois charges comprises') returning id into m8;

  -- Registre loi Hoguet : une inscription par mandat, dans l'ordre (numérotation par la base)
  for r in select m.*, n.name as neg_name, n.cci_attestation from public.immo_mandates m left join public.immo_negotiators n on n.id = m.negotiator_id where m.company_id = c and m.highlights like '[TEST]%' order by m.ref loop
    insert into public.immo_hoguet_register(company_id,order_no,registered_on,mandate_id,mandate_type,property_desc,owner_name,property_address,net_price,fee_ttc,negotiator_label,expires_on)
    values (c,0,r.taken_on,r.id,r.mandate_type,concat_ws(' ',r.property_type,case when r.surface is not null then r.surface||' m²' end),r.seller_name,concat_ws(', ',nullif(r.address,''),r.city),r.net_price,r.fee_ttc,concat(r.neg_name,' (',r.cci_attestation,')'),r.expires_on);
  end loop;
  update public.immo_hoguet_register set outcome='Vente signée (acte authentique) [TEST]', outcome_on=current_date-35 where company_id=c and mandate_id=m1;

  -- Pipeline acquéreurs
  insert into public.immo_opportunities(company_id,ref,entered_on,prospect_name,mandate_id,negotiator_id,stage,probability,value_fai,estimated_fee,source,last_contact,next_action,status) values
   (c,'DEAL-2026-001',current_date-130,'Lucas et Véronique Mercier',m1,n2,5,1,399000,19000,'SeLoger / Logic-Immo',current_date-35,'[TEST] Envoyer questionnaire de satisfaction','Gagné / Conclu'),
   (c,'DEAL-2026-002',current_date-60,'Benoît Girard',m2,n3,4,0.9,259700,14700,'Site Internet Agence',current_date-3,'[TEST] Préparer la signature de l''acte','En cours'),
   (c,'DEAL-2026-003',current_date-45,'Julien et Émilie Leroy',m4,n1,4,0.9,780000,30000,'Réseau & Bouche-à-oreille',current_date-5,'[TEST] Relancer le notaire pour le projet d''acte','En cours'),
   (c,'DEAL-2026-004',current_date-25,'Camille Renard',m5,n3,3,0.7,305950,15950,'LeBonCoin Immo',current_date-2,'[TEST] Contre-proposition vendeur à transmettre','En cours'),
   (c,'DEAL-2026-005',current_date-12,'Antoine Faure',m6,n1,2,0.4,472500,22500,'Partenaires Notaires & Banques',current_date-4,'[TEST] Organiser une 2e visite avec son banquier','En cours'),
   (c,'DEAL-2026-006',current_date-6,'Inès Bouchard',m3,n4,1,0.2,143775,8775,'Pige Téléphonique / Cadastre',current_date-1,'[TEST] Rappeler pour une première visite','En cours'),
   (c,'DEAL-2026-007',current_date-40,'Marc Vidal',m3,n4,2,0.4,143775,8775,'Bien''Ici / Figaro Immo',current_date-20,'[TEST] A acheté ailleurs','Perdu');

  -- Agenda (à venir)
  insert into public.immo_appointments(company_id,ref,starts_at,kind,mandate_id,negotiator_id,parties,phone,place,status,notes) values
   (c,'RDV-2026-001',date_trunc('day',now())+interval '1 day 14 hours 30 minutes','Signature Compromis de Vente',m2,n3,'B. Girard & M. Dupont','06 12 34 56 04','Étude Maître Lambert, Orléans','Confirmé','[TEST] Apporter le DDT complet'),
   (c,'RDV-2026-002',date_trunc('day',now())+interval '2 days 11 hours','Négociation & Offre d''Achat',m5,n3,'C. Renard & Mme Lefebvre','06 12 34 56 05','Agence','Confirmé','[TEST] Offre à 285 000 € net vendeur'),
   (c,'RDV-2026-003',date_trunc('day',now())+interval '3 days 16 hours','Contre-visite Acquéreur avec Expert',m4,n1,'J. & É. Leroy + architecte','06 12 34 56 06','Olivet','À confirmer','[TEST] Vérifier la charpente'),
   (c,'RDV-2026-004',date_trunc('day',now())+interval '4 days 9 hours 30 minutes','Prise de Mandat & Estimation Biens',null,n2,'M. et Mme Gautier','06 12 34 56 07','Saran','Confirmé','[TEST] Estimation maison 4 chambres'),
   (c,'RDV-2026-005',date_trunc('day',now())+interval '6 days 10 hours','Visite Découverte Acquéreur',m6,n1,'A. Faure','06 12 34 56 08','Orléans Bourgogne','Confirmé','[TEST] 2e visite avec son banquier'),
   (c,'RDV-2026-006',date_trunc('day',now())+interval '20 days 10 hours','Signature Acte Authentique (Clôture)',m4,n1,'J. & É. Leroy & Indivision Morel','','Étude Maître Lambert, Orléans','Confirmé','[TEST] Remise des clés après l''acte');

  -- Partenaires
  insert into public.immo_partners(company_id,ref,category,company_name,contact_name,area,phone,email,role,usual_delay,convention,status) values
   (c,'PAR-2026-001','Étude Notariale','Étude Lambert & Associés','Maître Lambert','Orléans Centre','02 38 00 00 01','notaire@exemple.test','[TEST] Rédaction des compromis et actes','Compromis sous 8 jours','','Partenaire Agréé'),
   (c,'PAR-2026-002','Diagnostiqueur DDT','Diag Loiret Expertise','Thomas Roy','Loiret','02 38 00 00 02','diag@exemple.test','[TEST] DDT complet','Rapport sous 48 h','-10 % pour les clients de l''agence','Partenaire Agréé'),
   (c,'PAR-2026-003','Courtier en Financement','Crédit Centre Courtage','Nadia Benali','Orléans','02 38 00 00 03','courtier@exemple.test','[TEST] Plans de financement acquéreurs','Accord de principe sous 72 h','Frais de dossier offerts','Partenaire Agréé'),
   (c,'PAR-2026-004','Partenaire Bancaire','Banque Régionale du Centre','Pierre Lenoir','Orléans','02 38 00 00 04','banque@exemple.test','[TEST] Prêts immobiliers','Offre sous 15 jours','','Référencé'),
   (c,'PAR-2026-005','Géomètre-Expert','Cabinet Géo Val de Loire','Anne Fabre','Loiret','02 38 00 00 05','geometre@exemple.test','[TEST] Bornage et division','Intervention sous 3 semaines','','Référencé'),
   (c,'PAR-2026-006','Média & Visite Virtuelle','Studio 360 Immo','Kevin Marchand','Orléans','02 38 00 00 06','photo@exemple.test','[TEST] Photos HDR et visites virtuelles','Sous 5 jours','Forfait agence','En test');

  -- Diagnostics
  insert into public.immo_diagnostics(company_id,ref,mandate_id,diagnostician,done_on,dpe_class,consumption_kwh,energy_audit,asbestos_lead,elec_gas,termites_erp,carrez_surface,status) values
   (c,'DDT-2026-001',m1,'Diag Loiret Expertise [TEST]',current_date-125,'C',142,'Non requis (classe C)','Négatif','Conforme','ERP fourni',null,'DDT Complet & Conforme'),
   (c,'DDT-2026-002',m2,'Diag Loiret Expertise [TEST]',current_date-80,'D',198,'Non requis (appartement)','Négatif','Conforme','ERP fourni',67.4,'DDT Complet & Conforme'),
   (c,'DDT-2026-003',m3,'Diag Loiret Expertise [TEST]',current_date-62,'E',265,'Non requis (appartement)','Négatif','Anomalie mineure','ERP fourni',41.2,'Anomalie à traiter'),
   (c,'DDT-2026-004',m5,'Diag Loiret Expertise [TEST]',current_date-42,'F',356,'Audit énergétique à commander','Plomb négatif','Conforme','ERP à renouveler',null,'À compléter'),
   (c,'DDT-2026-005',m4,'Diag Loiret Expertise [TEST]',current_date-200,'D',220,'Non requis (classe D)','Amiante : présence en toiture','Diagnostic gaz expiré','ERP fourni',null,'Diagnostic expiré');

  -- Transactions & honoraires (calculs faits par la base)
  insert into public.immo_transactions(company_id,ref,act_date,mandate_id,operation,property_label,buyer_name,seller_name,amount,fee_rate_ttc,vat_rate,negotiator_id,retrocession_rate,notary,status) values
   (c,'HON-2026-001',current_date-35,m1,'Vente Immobilière','Maison 145 m² · Orléans','Lucas et Véronique Mercier','Famille Durand',380000,0.06,0.2,n2,0.65,'Étude Lambert [TEST]','Encaissé Notaire'),
   (c,'HON-2026-002',current_date-12,null,'Location Résidentielle','Appartement T2 · Orléans Carmes','Léa Fontaine','M. Henri Blanc',9600,0.1,0.2,n4,0.5,'—','Facturé'),
   (c,'HON-2026-003',current_date+1,m2,'Vente Immobilière','Appartement T3 · Martroi','Benoît Girard','M. Marc Dupont',245000,0.06,0.2,n3,0.6,'Étude Lambert [TEST]','Compromis signé'),
   (c,'HON-2026-004',current_date+20,m4,'Vente Immobilière','Propriété de caractère · Olivet','Julien et Émilie Leroy','Indivision Morel',750000,0.04,0.2,n1,0.8,'Étude Lambert [TEST]','En attente virement notarié');
end $$;
