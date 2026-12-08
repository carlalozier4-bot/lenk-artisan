-- Relevé bancaire de test (agence « test lenkos immo »). Rejouable.
do $$
declare cid uuid := '84fecc2d-9da5-4cba-a344-0cb3a99a29be'; aid uuid;
begin
  select id into aid from public.bank_accounts where company_id=cid and name='Compte agence (test)';
  if aid is null then
    insert into public.bank_accounts(company_id,name,opening_balance,opening_date)
    values (cid,'Compte agence (test)',12500, current_date - 120) returning id into aid;
  end if;
  insert into public.bank_transactions(company_id,account_id,booked_on,label,amount_ttc,external_key)
  select cid,aid,d,l,a,k from (values
    (current_date-95,'VIR LOYER APPT 12 RUE DES LILAS',  850.00,'test-001'),
    (current_date-92,'VIR LOYER STUDIO GARE',             520.00,'test-002'),
    (current_date-90,'PRLV ASSURANCE RC PRO',            -142.50,'test-003'),
    (current_date-85,'VIR HONORAIRES VENTE DUPONT',      4200.00,'test-004'),
    (current_date-80,'CB MEUBLE IMMOBILIER PUBLICITE',   -389.90,'test-005'),
    (current_date-65,'VIR LOYER APPT 12 RUE DES LILAS',  850.00,'test-006'),
    (current_date-62,'VIR LOYER STUDIO GARE',             520.00,'test-007'),
    (current_date-60,'PRLV LOGICIEL ET TELECOM',         -96.00,'test-008'),
    (current_date-45,'VIR REVERSEMENT PROPRIETAIRE MARTIN',-1210.00,'test-009'),
    (current_date-35,'VIR LOYER APPT 12 RUE DES LILAS',  850.00,'test-010'),
    (current_date-32,'VIR LOYER STUDIO GARE',             520.00,'test-011'),
    (current_date-28,'CB PLOMBERIE DEPANNAGE LOGEMENT',  -215.00,'test-012'),
    (current_date-20,'VIR HONORAIRES LOCATION BERNARD',   780.00,'test-013'),
    (current_date-10,'PRLV ASSURANCE RC PRO',            -142.50,'test-014'),
    (current_date-4, 'VIR LOYER APPT 12 RUE DES LILAS',  850.00,'test-015')
  ) v(d,l,a,k)
  on conflict (company_id,account_id,external_key) do nothing;
end $$;
