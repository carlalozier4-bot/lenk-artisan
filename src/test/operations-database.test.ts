// @vitest-environment node
import postgres from 'postgres';
import { describe, it, expect } from 'vitest';
const connection = process.env['SUPABASE_DB_URL'];
let canExecute = false;
if (connection) {
  const probe = postgres(connection, { max: 1 });
  try { const rows = await probe`select has_function_privilege(current_user,'public.record_depot_stock_movement(uuid,uuid,numeric,uuid,text)','EXECUTE') and has_function_privilege(current_user,'public.issue_invoice(uuid,uuid)','EXECUTE') as allowed`; canExecute = rows[0]?.['allowed'] === true; } finally { await probe.end(); }
}
describe.skipIf(!connection || !canExecute)('Opérations atomiques en base (annulées après test ; accès RPC requis)', () => {
  async function run(check: (tx: postgres.TransactionSql, company: string) => Promise<void>) {
    if (!connection) return;
    const sql = postgres(connection, { max: 1 }), rollback = new Error('rollback');
    try { await sql.begin(async tx => {
      const owner = crypto.randomUUID();
      const rows = await tx`insert into public.companies(owner_id,name) values(${owner},'TEST OPERATIONS') returning id`;
      const company = String(rows[0]?.['id']);
      await tx`select set_config('request.jwt.claim.sub',${owner},true)`;
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: owner, role: 'authenticated' })},true)`;
      await check(tx, company); throw rollback;
    }); } catch (err) { if (err !== rollback) throw err; } finally { await sql.end(); }
  }
  it('réceptionne 5, consomme 2 et conserve le stock physique à 3', async () => run(async (tx, company) => {
    const item = await tx`insert into public.inventory(company_id,name,quantity) values(${company},'Produit',0) returning id`;
    const id = String(item[0]?.['id']);
    await tx`select public.record_depot_stock_movement(${company}::uuid,${id}::uuid,5,${crypto.randomUUID()}::uuid,'BL')`;
    await tx`select public.record_depot_stock_movement(${company}::uuid,${id}::uuid,-2,${crypto.randomUUID()}::uuid,'Sortie')`;
    expect(Number((await tx`select quantity from public.inventory where id=${id}`)[0]?.['quantity'])).toBe(3);
  }));
  it('une même demande de réception ne crée pas deux mouvements', async () => run(async (tx, company) => {
    const item = await tx`insert into public.inventory(company_id,name) values(${company},'Produit') returning id`;
    const id = String(item[0]?.['id']), key = crypto.randomUUID();
    for (let i = 0; i < 2; i++) await tx`select public.record_depot_stock_movement(${company}::uuid,${id}::uuid,5,${key}::uuid,'BL')`;
    expect(Number((await tx`select quantity from public.inventory where id=${id}`)[0]?.['quantity'])).toBe(5);
    expect((await tx`select id from public.stock_movements where inventory_id=${id}`)).toHaveLength(1);
  }));
  it('refuse un stock négatif et ne change pas les quantités', async () => run(async (tx, company) => {
    const item = await tx`insert into public.inventory(company_id,name,quantity) values(${company},'Produit',3) returning id`;
    const id = String(item[0]?.['id']);
    await expect(tx.savepoint(async sp => { await sp`select public.record_depot_stock_movement(${company}::uuid,${id}::uuid,-4,${crypto.randomUUID()}::uuid,'')`; })).rejects.toMatchObject({ code: 'P0001' });
    expect(Number((await tx`select quantity from public.inventory where id=${id}`)[0]?.['quantity'])).toBe(3);
  }));
  it('numérote une facture une seule fois et la rend immuable', async () => run(async (tx, company) => {
    const client = await tx`insert into public.clients(company_id,name) values(${company},'Client') returning id`;
    const invoice = await tx`insert into public.invoices(company_id,name,number,client_id,due_date,tax_mention,lines,total_ht,vat_amount,total_ttc) values(${company},'Travaux','BROUILLON',${String(client[0]?.['id'])},CURRENT_DATE+30,'TVA 20 %','[{"name":"Travaux","quantity":1,"unitPrice":100,"progress":100,"previousProgress":0,"vatRate":20}]'::jsonb,100,20,120) returning id`;
    const id = String(invoice[0]?.['id']);
    await tx`select public.issue_invoice(${company}::uuid,${id}::uuid)`;
    const before = await tx`select number,issue_date,total_ttc from public.invoices where id=${id}`;
    await tx`select public.issue_invoice(${company}::uuid,${id}::uuid)`;
    const after = await tx`select number from public.invoices where id=${id}`;
    expect(after[0]?.['number']).toBe(before[0]?.['number']); expect(String(before[0]?.['number'])).toMatch(/^FAC-\d{4}-000001$/); expect(Number(before[0]?.['total_ttc'])).toBe(120);
    await expect(tx.savepoint(async sp => { await sp`update public.invoices set total_ht=999 where id=${id}`; })).rejects.toThrow();
  }));
});