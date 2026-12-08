-- Bons de visite signés + comptes rendus de gestion de test. Rejouable.
do $$
declare cid uuid := '84fecc2d-9da5-4cba-a344-0cb3a99a29be';
        neg uuid := '6b9ce630-d39f-4939-b079-977804e45223';
        sig text := 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
        p record;
begin
  if not exists (select 1 from public.immo_visit_slips where company_id=cid and visitor_name='Camille Durand (test)') then
    insert into public.immo_visit_slips(company_id,negotiator_id,visited_at,visitor_name,visitor_phone,visitor_email,property_label,signature_png,feedback_interest,feedback_positive,feedback_negative,feedback_price)
    values
     (cid,neg,now()-interval '3 days','Camille Durand (test)','0601020304','camille.test@example.com','T3 lumineux – 12 rue des Lilas',sig,4,'Très lumineux, cuisine refaite','Bruit de la rue','Prix cohérent'),
     (cid,neg,now()-interval '1 day','Nadia Benali (test)','0605060708','nadia.test@example.com','Studio proche gare',sig,2,'Bien situé','Trop petit','Un peu élevé');
  end if;
  for p in select distinct owner_name from public.immo_properties where company_id=cid and owner_name<>'' loop
    if not exists (select 1 from public.immo_owner_payouts where company_id=cid and owner_name=p.owner_name) then
      insert into public.immo_owner_payouts(company_id,owner_name,period,rents_collected,fees_ttc,expenses,net_amount,paid_on,comment)
      values (cid,p.owner_name,date_trunc('month',current_date-interval '1 month')::date,1370,95.90,215,1059.10,current_date-5,'Loyers encaissés dans les délais. Une réparation de plomberie a été avancée et refacturée au locataire.');
    end if;
  end loop;
end $$;
