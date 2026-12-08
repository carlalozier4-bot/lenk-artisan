// @vitest-environment node
import postgres from 'postgres';
import {describe,it,expect} from 'vitest';
const connection=process.env['SUPABASE_DB_URL'];
let canLockBank=false;
if(connection){const sql=postgres(connection,{max:1});try{canLockBank=(await sql`select has_table_privilege(current_user,'public.bank_transactions','UPDATE') as ok`)[0]?.['ok']===true;}finally{await sql.end();}}
describe.skipIf(!connection)('Finance avancée : invariants en base',()=>{
 async function run(check:(tx:postgres.TransactionSql,company:string,project:string)=>Promise<void>){
  if(!connection)return;const sql=postgres(connection,{max:1}),rollback=new Error('rollback');
  try{await sql.begin(async tx=>{
   const company=String((await tx`insert into public.companies(owner_id,name) values(${crypto.randomUUID()},'Finance test') returning id`)[0]?.['id']);
   const project=String((await tx`insert into public.projects(company_id,name,code) values(${company},'Chantier','TEST') returning id`)[0]?.['id']);
   await check(tx,company,project);throw rollback;
  });}catch(e){if(e!==rollback)throw e;}finally{await sql.end();}
 }
 it('consolide 100 € de matériaux et 60 € de pointage sans inclure un brouillon de 1000 €',async()=>run(async(tx,c,p)=>{
  const employee=String((await tx`insert into public.employees(company_id,name,employer_rate) values(${c},'Salarié',30) returning id`)[0]?.['id']);
  await tx`insert into public.timesheets(company_id,project_id,employee_id,name,hours) values(${c},${p},${employee},'2 heures',2)`;
  await tx`insert into public.expenses(company_id,project_id,name,amount_ht) values(${c},${p},'Matériaux',100)`;
  await tx`insert into public.invoices(company_id,project_id,name,number,total_ht) values(${c},${p},'Brouillon','B',1000)`;
  const r=(await tx`select * from public.trade_profitability where company_id=${c} and project_id=${p}`)[0];
  expect(Number(r?.['cost_ht'])).toBe(160);expect(Number(r?.['revenue_ht'])).toBe(0);expect(r?.['trade_name']).toBe('Non affecté');
 }));
 it('refuse une affectation à une source étrangère',async()=>run(async(tx,c)=>{
  const trade=String((await tx`insert into public.company_trades(company_id,name) values(${c},'Maçonnerie') returning id`)[0]?.['id']);
  await expect(tx.savepoint(async sp=>{await sp`insert into public.trade_assignments(company_id,trade_id,source_type,source_id) values(${c},${trade},'expense',${crypto.randomUUID()})`;})).rejects.toThrow();
 }));
 it('refuse une zone 6 et un montant indemnitaire supérieur au barème',async()=>run(async(tx,c,p)=>{
  await expect(tx.savepoint(async sp=>{await sp`insert into public.allowance_rates(company_id,zone,effective_from,meal,transport,travel) values(${c},6,'2026-01-01',12,8,5)`;})).rejects.toMatchObject({code:'23514'});
  const rate=String((await tx`insert into public.allowance_rates(company_id,zone,effective_from,meal,transport,travel) values(${c},1,'2026-01-01',12,8,5) returning id`)[0]?.['id']);
  const employee=String((await tx`insert into public.employees(company_id,name) values(${c},'Salarié') returning id`)[0]?.['id']);
  const expense=String((await tx`insert into public.expenses(company_id,project_id,name,category,amount_ht,tva_rate,spent_on) values(${c},${p},'Indemnités','Indemnités',26,0,'2026-11-01') returning id`)[0]?.['id']);
  await expect(tx.savepoint(async sp=>{await sp`insert into public.allowance_entries(company_id,employee_id,project_id,rate_id,worked_on,meal_amount,transport_amount,travel_amount,expense_id) values(${c},${employee},${p},${rate},'2026-11-01',13,8,5,${expense})`;})).rejects.toThrow();
 }));
 it.skipIf(!canLockBank)('rapproche un débit TTC de 120 € puis refuse un dépassement et un doublon de clé',async()=>run(async(tx,c,p)=>{
  const account=String((await tx`insert into public.bank_accounts(company_id,name,opening_date) values(${c},'Banque','2026-01-01') returning id`)[0]?.['id']);
  const movement=String((await tx`insert into public.bank_transactions(company_id,account_id,booked_on,label,amount_ttc,external_key) values(${c},${account},'2026-11-01','Négoce',-120,'REF1') returning id`)[0]?.['id']);
  const expense=String((await tx`insert into public.expenses(company_id,project_id,name,amount_ht,tva_rate) values(${c},${p},'Matériaux',100,20) returning id`)[0]?.['id']);
  const key=crypto.randomUUID();
  await tx`insert into public.bank_matches(company_id,transaction_id,expense_id,amount_ttc,request_key) values(${c},${movement},${expense},120,${key})`;
  await tx`insert into public.bank_matches(company_id,transaction_id,expense_id,amount_ttc,request_key) values(${c},${movement},${expense},120,${key})`;
  expect(Number((await tx`select count(*) as n from public.bank_matches where transaction_id=${movement}`)[0]?.['n'])).toBe(1);
  await expect(tx.savepoint(async sp=>{await sp`insert into public.bank_matches(company_id,transaction_id,expense_id,amount_ttc,request_key) values(${c},${movement},${expense},1,${crypto.randomUUID()})`;})).rejects.toThrow();
 }));
 it('compte 25 € d’indemnités une seule fois et conserve le barème daté',async()=>run(async(tx,c,p)=>{
  const rate=String((await tx`insert into public.allowance_rates(company_id,zone,effective_from,meal,transport,travel) values(${c},1,'2026-01-01',12,8,5) returning id`)[0]?.['id']);
  const employee=String((await tx`insert into public.employees(company_id,name) values(${c},'Salarié') returning id`)[0]?.['id']);
  const expense=String((await tx`insert into public.expenses(company_id,project_id,name,category,amount_ht,tva_rate,spent_on) values(${c},${p},'Indemnités','Indemnités',25,0,'2026-11-01') returning id`)[0]?.['id']);
  await tx`insert into public.allowance_entries(company_id,employee_id,project_id,rate_id,worked_on,meal_amount,transport_amount,travel_amount,expense_id) values(${c},${employee},${p},${rate},'2026-11-01',12,8,5,${expense})`;
  await tx`insert into public.allowance_rates(company_id,zone,effective_from,meal,transport,travel) values(${c},1,'2026-11-02',20,10,10)`;
  expect(Number((await tx`select sum(cost_ht) as total from public.project_cost_events where company_id=${c}`)[0]?.['total'])).toBe(25);
  expect(Number((await tx`select meal_amount from public.allowance_entries where company_id=${c}`)[0]?.['meal_amount'])).toBe(12);
 }));
});