-- Données de TEST (fictives) de la location et de la gestion locative pour l'agence « test lenkos immo ».
-- Toutes les lignes sont marquées « [TEST] » dans un champ texte. Sans effet si elles sont déjà présentes.
do $$
declare
  c uuid := '84fecc2d-9da5-4cba-a344-0cb3a99a29be';
  n uuid;
  p1 uuid; p2 uuid; p3 uuid; p4 uuid;
  l1 uuid; l2 uuid; l3 uuid; l4 uuid;
  m0 date := date_trunc('month', current_date)::date;
  m1 date := (date_trunc('month', current_date) - interval '1 month')::date;
  m2 date := (date_trunc('month', current_date) - interval '2 month')::date;
  png text := 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
begin
  if not exists (select 1 from public.companies where id = c) then
    raise notice 'Agence de test absente'; return;
  end if;
  if exists (select 1 from public.immo_properties where company_id = c and notes like '[TEST]%') then
    raise notice 'Données de location déjà présentes'; return;
  end if;
  select id into n from public.immo_negotiators where company_id = c and name = 'Céline Dubois' limit 1;

  insert into public.immo_properties(company_id,ref,address,city,property_type,surface,rooms,furnished,zone,owner_name,owner_email,negotiator_id,management_fee_rate,dpe_class,status,notes) values
    (c,'BIEN-2026-001','8 rue des Carmes','Orléans','Appartement T1/T2',38,2,false,'Zone tendue','Henri Blanc','blanc@exemple.test',n,0.07,'D','Loué','[TEST] T2 lumineux, centre historique') returning id into p1;
  insert into public.immo_properties(company_id,ref,address,city,property_type,surface,rooms,furnished,zone,owner_name,owner_email,negotiator_id,management_fee_rate,dpe_class,status,notes) values
    (c,'BIEN-2026-002','21 place du Martroi','Orléans','Appartement T3/T4+',67,3,false,'Zone tendue','Mme Aubert','aubert@exemple.test',n,0.065,'C','Loué','[TEST] T3 avec balcon') returning id into p2;
  insert into public.immo_properties(company_id,ref,address,city,property_type,surface,rooms,furnished,zone,owner_name,owner_email,negotiator_id,management_fee_rate,dpe_class,status,notes) values
    (c,'BIEN-2026-003','4 rue Bannier','Orléans','Appartement T1/T2',22,1,true,'Zone tendue','Mme Aubert','aubert@exemple.test',n,0.065,'E','Loué','[TEST] Studio meublé étudiant') returning id into p3;
  insert into public.immo_properties(company_id,ref,address,city,property_type,surface,rooms,furnished,zone,owner_name,owner_email,negotiator_id,management_fee_rate,dpe_class,status,notes) values
    (c,'BIEN-2026-004','15 allée des Tilleuls','Olivet','Maison Individuelle / Villa',110,5,false,'Autre zone','Indivision Morel','morel@exemple.test',n,0.07,'C','À louer','[TEST] Maison avec jardin, libre à la location') returning id into p4;

  insert into public.immo_leases(company_id,ref,property_id,tenant_name,tenant_email,tenant_phone,start_on,end_on,rent_hc,charges,deposit,payment_day,irl_quarter,irl_value,next_revision_on,status) values
    (c,'BAIL-2026-001',p1,'Léa Fontaine','lea.fontaine@exemple.test','06 20 00 00 01',current_date-345,null,560,60,560,5,'T1 2026',146.60,current_date+20,'En cours') returning id into l1;
  insert into public.immo_leases(company_id,ref,property_id,tenant_name,tenant_email,tenant_phone,start_on,end_on,rent_hc,charges,deposit,payment_day,irl_quarter,irl_value,next_revision_on,status) values
    (c,'BAIL-2026-002',p2,'Famille Petit','petit@exemple.test','06 20 00 00 02',current_date-500,null,780,90,780,5,'T4 2025',145.78,current_date+200,'En cours') returning id into l2;
  insert into public.immo_leases(company_id,ref,property_id,tenant_name,tenant_email,tenant_phone,start_on,end_on,rent_hc,charges,deposit,payment_day,irl_quarter,irl_value,next_revision_on,status) values
    (c,'BAIL-2026-003',p3,'Karim Haddad','karim.haddad@exemple.test','06 20 00 00 03',current_date-150,current_date+60,480,40,960,5,'T1 2026',146.60,current_date+215,'En cours') returning id into l3;
  insert into public.immo_leases(company_id,ref,property_id,tenant_name,tenant_email,tenant_phone,start_on,end_on,rent_hc,charges,deposit,payment_day,status,exit_on,notice_given_on) values
    (c,'BAIL-2026-004',p4,'Éric Vidal','eric.vidal@exemple.test','06 20 00 00 04',current_date-900,current_date-40,1100,0,1100,5,'Terminé',current_date-40,current_date-130) returning id into l4;

  -- Appels de loyer : deux mois payés, puis le mois courant (un payé, un impayé, un partiel) ; le studio a un loyer du mois dernier impayé.
  insert into public.immo_rent_calls(company_id,lease_id,period,rent_hc,charges,amount_paid,paid_on) values
    (c,l1,m2,560,60,620,m2+4), (c,l1,m1,560,60,620,m1+3), (c,l1,m0,560,60,620,m0+2),
    (c,l2,m2,780,90,870,m2+5), (c,l2,m1,780,90,870,m1+6), (c,l2,m0,780,90,0,null),
    (c,l3,m2,480,40,520,m2+4), (c,l3,m1,480,40,0,null),    (c,l3,m0,480,40,250,m0+1);

  insert into public.immo_property_expenses(company_id,property_id,spent_on,label,supplier,amount,recoverable) values
    (c,p2,current_date-20,'Réparation de la chaudière [TEST]','Plomberie Centre',185.50,false),
    (c,p1,current_date-8,'Remplacement du joint de robinet [TEST]','Plomberie Centre',42.00,true),
    (c,p4,current_date-60,'Taxe foncière [TEST]','Trésor public',1140.00,false);

  insert into public.immo_applicants(company_id,ref,property_id,name,email,phone,monthly_income,occupants,guarantor,status,notes) values
    (c,'CAND-2026-001',p4,'Famille Roche','roche@exemple.test','06 30 00 00 01',4200,4,'Aucun (revenus suffisants)','Dossier complet','[TEST] 2 salaires en CDI'),
    (c,'CAND-2026-002',p4,'Inès Marchand','ines.marchand@exemple.test','06 30 00 00 02',2100,1,'Garantie Visale','Visite faite','[TEST] CDI, période d''essai terminée'),
    (c,'CAND-2026-003',p4,'Paul Garnier','paul.garnier@exemple.test','06 30 00 00 03',1800,2,'Parents garants','Dossier reçu','[TEST] Pièces manquantes : avis d''imposition');

  insert into public.immo_inspections(company_id,lease_id,kind,done_on,keys_count,meters,remarks,conforming,tenant_signature_png,signed_on) values
    (c,l2,'Entrée',current_date-500,2,'Eau 0412, électricité 18 220','[TEST] Parquet en bon état, peinture neuve',true,png,now()-interval '500 days'),
    (c,l1,'Entrée',current_date-345,2,'Eau 0155, électricité 9 870','[TEST] Rayure sur le plan de travail',true,null,null),
    (c,l4,'Entrée',current_date-900,3,'Eau 0010, électricité 4 200','[TEST] Maison en bon état',true,png,now()-interval '900 days'),
    (c,l4,'Sortie',current_date-40,3,'Eau 0988, électricité 31 400','[TEST] Aucune dégradation constatée',true,png,now()-interval '40 days');
end $$;
