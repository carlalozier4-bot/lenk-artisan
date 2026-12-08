// @vitest-environment node
import postgres from "postgres";
import { describe,it,expect } from "vitest";
const connection=process.env["SUPABASE_DB_URL"];
describe.skipIf(!connection)("Schéma multi-entreprises réel",()=>{
  it("active RLS et retire les droits anonymes sur chaque table",async()=>{
    if(!connection)return;const sql=postgres(connection,{max:1});
    try {const rows=await sql`select tablename,rowsecurity,has_table_privilege('anon',format('public.%I',tablename),'SELECT') as anonymous from pg_tables where schemaname='public'`;
      expect(rows.length).toBeGreaterThanOrEqual(11);
      for(const row of rows){expect(row['rowsecurity'],String(row['tablename'])).toBe(true);expect(row['anonymous'],String(row['tablename'])).toBe(false);}
    }finally{await sql.end();}
  });
  it.each(['clients','projects','quotes','invoices','expenses','timesheets','subcontractors','inventory','equipment','safety_duerp','waste_bsdd'])("protège les lectures et mutations de %s",async table=>{
    if(!connection)return;const sql=postgres(connection,{max:1});try{
      const policies=await sql`select cmd,qual,with_check from pg_policies where schemaname='public' and tablename=${table}`;
      expect(policies).toHaveLength(1);expect(policies[0]?.['cmd']).toBe('ALL');
      expect(policies[0]?.['qual']).toBe(`can_access_company(company_id, '${table}'::text)`);
      expect(policies[0]?.['with_check']).toBe(`can_access_company(company_id, '${table}'::text)`);
    }finally{await sql.end();}
  });
  it('limite les encaissements à la lecture et ajout autorisés par entreprise',async()=>{
    if(!connection)return;const sql=postgres(connection,{max:1});try{
      const rights=await sql`select has_table_privilege('authenticated','public.invoice_receipts','SELECT') as read,has_table_privilege('authenticated','public.invoice_receipts','INSERT') as insert,has_table_privilege('authenticated','public.invoice_receipts','UPDATE') as update,has_table_privilege('authenticated','public.invoice_receipts','DELETE') as delete`;
      expect(rights[0]).toEqual({read:true,insert:true,update:false,delete:false});
      const policies=await sql`select qual,with_check from pg_policies where schemaname='public' and tablename='invoice_receipts'`;
      expect(policies.some(p=>String(p['qual']).includes("can_access_company(company_id, 'invoices'::text)"))).toBe(true);
      expect(policies.some(p=>String(p['with_check']).includes("can_access_company(company_id, 'invoices'::text)"))).toBe(true);
    }finally{await sql.end();}
  });
  it('réserve les déclarations au dirigeant',async()=>{
    if(!connection)return;const sql=postgres(connection,{max:1});try{
      const policies=await sql`select qual,with_check from pg_policies where schemaname='public' and tablename='fiscal_declarations'`;
      expect(policies[0]?.['qual']).toBe('is_company_owner(company_id)');
      expect(policies[0]?.['with_check']).toBe('is_company_owner(company_id)');
    }finally{await sql.end();}
  });
});