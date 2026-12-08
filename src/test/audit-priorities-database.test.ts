// @vitest-environment node
import postgres from 'postgres';
import { describe, it, expect } from 'vitest';
const connection = process.env['SUPABASE_DB_URL'];
let canUpdateQuotes=false;
if(connection){const sql=postgres(connection,{max:1});try{canUpdateQuotes=(await sql`select has_table_privilege(current_user,'public.quotes','UPDATE') and has_table_privilege(current_user,'public.projects','UPDATE') as allowed`)[0]?.['allowed']===true;}finally{await sql.end();}}
describe.skipIf(!connection)('Priorités audit : intégrité et coûts (transactions annulées)', () => {
  async function run(check: (tx: postgres.TransactionSql, company: string) => Promise<void>) {
    if (!connection) return;
    const sql = postgres(connection, { max: 1 }), rollback = new Error('rollback');
    try { await sql.begin(async tx => {
      const owner = crypto.randomUUID();
      const rows = await tx`insert into public.companies(owner_id,name) values(${owner},'TEST AUDIT') returning id`;
      const company = String(rows[0]?.['id']);
      await tx`select set_config('request.jwt.claim.sub',${owner},true)`;
      await tx`select set_config('request.jwt.claims',${JSON.stringify({sub:owner,role:'authenticated'})},true)`;
      await check(tx, company); throw rollback;
    }); } catch (err) { if (err !== rollback) throw err; } finally { await sql.end(); }
  }
  it('refuse un statut chantier inconnu mais conserve Planifié', async () => run(async (tx, company) => {
    await tx`insert into public.projects(company_id,name,code,status) values(${company},'Projet','P','Planifié')`;
    await expect(tx.savepoint(async sp => { await sp`insert into public.projects(company_id,name,code,status) values(${company},'Projet','X','Inventé')`; })).rejects.toMatchObject({code:'23514'});
  }));
  it('refuse une TVA facture de 17 % et un statut devis inconnu', async () => run(async (tx, company) => {
    await expect(tx.savepoint(async sp => { await sp`insert into public.invoices(company_id,name,number,tva_rate) values(${company},'Facture','F',17)`; })).rejects.toMatchObject({code:'23514'});
    await expect(tx.savepoint(async sp => { await sp`insert into public.quotes(company_id,name,number,status) values(${company},'Devis','D','Inventé')`; })).rejects.toMatchObject({code:'23514'});
  }));
  it('fige le taux entreprise à 12 % sur une insertion directement émise, sans reprendre 99 % fournis', async () => run(async (tx, company) => {
    const other = String((await tx`insert into public.companies(owner_id,name,late_payment_rate) values(${crypto.randomUUID()},'TAUX',12) returning id`)[0]?.['id']);
    const result = (await tx`insert into public.invoices(company_id,name,number,issue_date,late_payment_rate) values(${other},'Facture','INSERT-RATE','2026-11-05',99) returning late_payment_rate`)[0];
    expect(Number(result?.['late_payment_rate'])).toBe(12);
  }));
  it.skipIf(!canUpdateQuotes)('initialise le budget à 1000 puis protège tout le devis signé et sa suppression', async () => run(async (tx, company) => {
    const project = String((await tx`insert into public.projects(company_id,name,code) values(${company},'Projet','P') returning id`)[0]?.['id']);
    const quote = String((await tx`insert into public.quotes(company_id,name,number,project_id,total_ht) values(${company},'Devis','D',${project},1000) returning id`)[0]?.['id']);
    await tx`update public.quotes set status='Signé' where id=${quote}`;
    expect(Number((await tx`select budget_ht from public.projects where id=${project}`)[0]?.['budget_ht'])).toBe(1000);
    for (const action of ['status','amount','delete']) await expect(tx.savepoint(async sp => {
      if(action==='status') await sp`update public.quotes set status='Brouillon' where id=${quote}`;
      if(action==='amount') await sp`update public.quotes set total_ht=999 where id=${quote}`;
      if(action==='delete') await sp`delete from public.quotes where id=${quote}`;
    })).rejects.toThrow();
  }));
  it('additionne 2 heures à 30 et 1 jour à 200, sans additionner des heures au forfait jour', async () => run(async (tx, company) => {
    const project = String((await tx`insert into public.projects(company_id,name,code) values(${company},'Projet','P') returning id`)[0]?.['id']);
    const hourly = String((await tx`insert into public.employees(company_id,name,pay_mode,employer_rate) values(${company},'Horaire','hourly',30) returning id`)[0]?.['id']);
    const daily = String((await tx`insert into public.employees(company_id,name,pay_mode,employer_rate) values(${company},'Jour','daily',200) returning id`)[0]?.['id']);
    await tx`insert into public.timesheets(company_id,project_id,employee_id,name,hours,days,payment_status) values(${company},${project},${hourly},'Heures',2,0,'paid'),(${company},${project},${daily},'Jour',8,1,'pending')`;
    await tx`insert into public.expenses(company_id,project_id,name,amount_ht) values(${company},${project},'Achats',100)`;
    await tx`insert into public.equipment(company_id,project_id,name,amount_ht) values(${company},${project},'Acquisition',5000)`;
    const result=(await tx`select * from public.project_disbursements where project_id=${project}`)[0];
    expect(Number(result?.['labour_ht'])).toBe(260);
    expect(Number(result?.['pending_labour_ht'])).toBe(200);
    expect(Number(result?.['debourse_sec_ht'])).toBe(360);
  }));
});