-- DONNÉES FICTIVES pour tester LENK OS. À coller dans Supabase > SQL Editor, puis Run.
-- Cible : l'entreprise dont le nom contient « test lenkos ». Rejouable sans doublon.
DO $$
DECLARE c uuid; cl1 uuid; cl2 uuid; cl3 uuid; p1 uuid; p2 uuid; p3 uuid; q1 uuid; q2 uuid; q3 uuid; q4 uuid; i1 uuid;
  l1 jsonb; l2 jsonb; l3 jsonb;
BEGIN
  SELECT id INTO c FROM public.companies WHERE name ILIKE '%test lenkos%' ORDER BY created_at LIMIT 1;
  IF c IS NULL THEN RAISE EXCEPTION 'Entreprise « test lenkos » introuvable'; END IF;
  IF EXISTS (SELECT 1 FROM public.clients WHERE company_id=c AND notes='DONNEES TEST') THEN RAISE NOTICE 'Données de test déjà présentes'; RETURN; END IF;

  INSERT INTO public.clients(company_id,name,first_name,email,phone,address,city,client_type,notes) VALUES (c,'Martin','Sophie','sophie.martin@exemple.test','0612345678','12 rue des Lilas','Lyon','particulier','DONNEES TEST') RETURNING id INTO cl1;
  INSERT INTO public.clients(company_id,name,first_name,email,phone,address,city,client_type,notes,vip) VALUES (c,'Bernard Promotion','Paul','contact@bernard-promo.test','0623456789','8 avenue Foch','Villeurbanne','professionnel','DONNEES TEST',true) RETURNING id INTO cl2;
  INSERT INTO public.clients(company_id,name,first_name,email,phone,address,city,client_type,notes) VALUES (c,'Durand','Karim','karim.durand@exemple.test','0634567890','3 impasse du Moulin','Bron','particulier','DONNEES TEST') RETURNING id INTO cl3;

  INSERT INTO public.projects(company_id,code,name,address,client_id,budget_ht,progress,start_date,end_date,status,notes,target_margin,planned_cost) VALUES (c,'CH-T001','Rénovation salle de bain Martin','12 rue des Lilas, Lyon',cl1,0,60,CURRENT_DATE-20,CURRENT_DATE+15,'En cours','DONNEES TEST',35,5200) RETURNING id INTO p1;
  INSERT INTO public.projects(company_id,code,name,address,client_id,budget_ht,progress,start_date,end_date,status,notes,target_margin,planned_cost) VALUES (c,'CH-T002','Extension maison Bernard (lot gros œuvre)','8 avenue Foch, Villeurbanne',cl2,0,30,CURRENT_DATE-45,CURRENT_DATE+60,'En cours','DONNEES TEST',30,31000) RETURNING id INTO p2;
  INSERT INTO public.projects(company_id,code,name,address,client_id,budget_ht,progress,start_date,end_date,status,notes,target_margin,planned_cost) VALUES (c,'CH-T003','Peinture et sols Durand','3 impasse du Moulin, Bron',cl3,0,0,CURRENT_DATE+10,CURRENT_DATE+25,'Planifié','DONNEES TEST',35,2100) RETURNING id INTO p3;

  l1 := '[{"name":"Dépose et évacuation ancienne salle de bain","quantity":1,"unitPrice":900,"progress":100,"previousProgress":0,"vatRate":10,"labourHours":14,"labourRate":45,"materialCost":50},{"name":"Plomberie et carrelage","quantity":1,"unitPrice":4600,"progress":100,"previousProgress":0,"vatRate":10,"labourHours":60,"labourRate":45,"materialCost":1500},{"name":"Meuble vasque et robinetterie","quantity":1,"unitPrice":1500,"progress":100,"previousProgress":0,"vatRate":10,"labourHours":6,"labourRate":45,"materialCost":800}]';
  l2 := '[{"name":"Terrassement et fondations","quantity":1,"unitPrice":14000,"progress":100,"previousProgress":0,"vatRate":20,"labourHours":120,"labourRate":45,"materialCost":4000},{"name":"Élévation murs parpaings","quantity":1,"unitPrice":26000,"progress":100,"previousProgress":0,"vatRate":20,"labourHours":220,"labourRate":45,"materialCost":9000}]';
  l3 := '[{"name":"Peinture murs et plafonds 60 m²","quantity":60,"unitPrice":28,"progress":100,"previousProgress":0,"vatRate":10,"labourHours":30,"labourRate":45,"materialCost":350},{"name":"Pose parquet stratifié 25 m²","quantity":25,"unitPrice":62,"progress":100,"previousProgress":0,"vatRate":10,"labourHours":16,"labourRate":45,"materialCost":600}]';

  -- Devis signés (Brouillon -> Signé : numérotation DEV- et budget chantier automatiques)
  INSERT INTO public.quotes(company_id,name,number,client_id,project_id,lines,total_ht,planned_cost,status,kind,version,notes) VALUES (c,'Salle de bain Martin','BROUILLON-TEST0001',cl1,p1,l1,7000,5200,'Brouillon','Devis',1,'DONNEES TEST') RETURNING id INTO q1;
  INSERT INTO public.quotes(company_id,name,number,client_id,project_id,lines,total_ht,planned_cost,status,kind,version,notes) VALUES (c,'Extension Bernard - gros œuvre','BROUILLON-TEST0002',cl2,p2,l2,40000,31000,'Brouillon','Devis',1,'DONNEES TEST') RETURNING id INTO q2;
  UPDATE public.quotes SET status='Signé' WHERE id IN (q1,q2);
  -- Avenant signé sur le chantier Bernard
  INSERT INTO public.quotes(company_id,name,number,client_id,project_id,lines,total_ht,planned_cost,status,kind,version,parent_quote_id,delay_days,notes) VALUES (c,'Avenant : terrasse béton','BROUILLON-TEST0003',cl2,p2,'[{"name":"Terrasse béton 30 m²","quantity":30,"unitPrice":100,"progress":100,"previousProgress":0,"vatRate":20,"labourHours":20,"labourRate":45,"materialCost":900}]',3000,1800,'Brouillon','Avenant',1,q2,5,'DONNEES TEST') RETURNING id INTO q3;
  UPDATE public.quotes SET status='Signé' WHERE id=q3;
  -- Devis envoyé en attente (Durand) + chiffrage à transformer
  INSERT INTO public.quotes(company_id,name,number,client_id,project_id,lines,total_ht,planned_cost,status,kind,version,notes) VALUES (c,'Peinture et sols Durand','BROUILLON-TEST0004',cl3,p3,l3,3230,2100,'Brouillon','Devis',1,'DONNEES TEST') RETURNING id INTO q4;
  UPDATE public.quotes SET status='Envoyé' WHERE id=q4;
  INSERT INTO public.quotes(company_id,name,number,client_id,project_id,lines,total_ht,planned_cost,status,kind,version,notes) VALUES (c,'Chiffrage : cloison placo Martin','CHF-TEST0001',cl1,p1,'[{"name":"Cloison placo BA13 12 m²","quantity":12,"unitPrice":65,"progress":100,"previousProgress":0,"vatRate":10,"labourHours":10,"labourRate":45,"materialCost":180}]',780,630,'Brouillon','Chiffrage',1,'DONNEES TEST');

  -- Factures : acompte payé + situation émise (échue) + brouillon, et un avoir
  INSERT INTO public.invoices(company_id,name,number,client_id,project_id,quote_id,kind,status,issue_date,due_date,total_ht,vat_amount,total_ttc,payable_ttc,tva_rate,lines,notes) VALUES (c,'Acompte 30 % salle de bain','FAC-2026-T0001',cl1,p1,q1,'Acompte','Payée',CURRENT_DATE-22,CURRENT_DATE+8,2100,210,2310,2310,10,'[{"name":"Acompte 30 % sur marché salle de bain","quantity":1,"unitPrice":2100,"progress":100,"previousProgress":0,"vatRate":10}]','DONNEES TEST');
  INSERT INTO public.invoices(company_id,name,number,client_id,project_id,quote_id,kind,status,issue_date,due_date,total_ht,vat_amount,total_ttc,payable_ttc,tva_rate,lines,notes) VALUES (c,'Situation n°1 extension Bernard','FAC-2026-T0002',cl2,p2,q2,'Situation','Émise',CURRENT_DATE-50,CURRENT_DATE-20,12000,2400,14400,14400,20,'[{"name":"Situation n°1 : terrassement et fondations","quantity":1,"unitPrice":12000,"progress":100,"previousProgress":0,"vatRate":20}]','DONNEES TEST') RETURNING id INTO i1;
  INSERT INTO public.invoices(company_id,name,number,client_id,project_id,kind,status,total_ht,tva_rate,lines,notes) VALUES (c,'Situation n°2 extension Bernard (brouillon)','BROUILLON-TEST-F3',cl2,p2,'Situation','Brouillon',9000,20,'[]','DONNEES TEST');

  -- Dépenses
  INSERT INTO public.expenses(company_id,name,supplier,category,project_id,amount_ht,tva_rate,spent_on,notes) VALUES
   (c,'Carrelage grès cérame','Point P','Matériaux',p1,1380,20,CURRENT_DATE-18,'DONNEES TEST'),
   (c,'Sanitaires et robinetterie','Cedeo','Matériaux',p1,760,20,CURRENT_DATE-15,'DONNEES TEST'),
   (c,'Main-d''œuvre carreleur (sous-traitance)','Carrelage Pro','Sous-traitance',p1,1900,20,CURRENT_DATE-10,'DONNEES TEST'),
   (c,'Béton et parpaings','Gedimat','Matériaux',p2,9800,20,CURRENT_DATE-40,'DONNEES TEST'),
   (c,'Location mini-pelle 2 semaines','Kiloutou','Location',p2,1600,20,CURRENT_DATE-42,'DONNEES TEST'),
   (c,'Carburant utilitaire','Total','Frais généraux',NULL,142,20,CURRENT_DATE-5,'DONNEES TEST');

  RAISE NOTICE 'Données de test créées pour l''entreprise %', c;
END $$;
