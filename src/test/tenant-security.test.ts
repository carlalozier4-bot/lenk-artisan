// @vitest-environment node
import postgres from "postgres";
import { describe, it, expect } from "vitest";
const connection=process.env["SUPABASE_DB_URL"];
let canAssumeAuthenticated=false;
if(connection){
  const probe=postgres(connection,{max:1});
  try{const result=await probe`select pg_has_role(current_user,'authenticated','MEMBER') as allowed`;canAssumeAuthenticated=result[0]?.['allowed']===true;}
  finally{await probe.end();}
}
// The sandbox connection can inspect schema but cannot always assume API roles.
// Do not broaden database privileges just to run a test.
describe.skipIf(!connection||!canAssumeAuthenticated)("Isolation des entreprises (nécessite SET ROLE authenticated, transactions annulées)",()=>{
  async function transaction(check:(sql:postgres.TransactionSql,a:string,b:string)=>Promise<void>){
    if(!connection)return;
    const sql=postgres(connection,{max:1});const rollback=new Error("test rollback");
    try{await sql.begin(async tx=>{
      const ownerA=crypto.randomUUID(),ownerB=crypto.randomUUID();
      const a=await tx`insert into public.companies(owner_id,name) values(${ownerA},'TEST A') returning id`;
      const b=await tx`insert into public.companies(owner_id,name) values(${ownerB},'TEST B') returning id`;
      const companyA=String(a[0]?.['id']),companyB=String(b[0]?.['id']);
      await tx`insert into public.clients(company_id,name) values(${companyA},'CLIENT A'),(${companyB},'CLIENT B')`;
      await tx`select set_config('request.jwt.claim.sub',${ownerA},true)`;
      await tx`select set_config('request.jwt.claims',${JSON.stringify({sub:ownerA,role:'authenticated'})},true)`;
      await tx`set local role authenticated`;
      await check(tx,companyA,companyB);throw rollback;
    });}catch(err){if(err!==rollback)throw err;}finally{await sql.end();}
  }
  it("ne lit que son entreprise et ses clients",async()=>transaction(async(tx,a)=>{
    const companies=await tx`select id from public.companies`;expect(companies).toHaveLength(1);expect(companies[0]?.['id']).toBe(a);
    const clients=await tx`select name from public.clients`;expect(clients.map(r=>r['name'])).toEqual(['CLIENT A']);
  }));
  it("ne modifie ni ne supprime les clients d’une autre entreprise",async()=>transaction(async(tx,a,b)=>{
    const updated=await tx`update public.clients set name='VOL' where company_id=${b} returning id`;expect(updated).toHaveLength(0);
    const deleted=await tx`delete from public.clients where company_id=${b} returning id`;expect(deleted).toHaveLength(0);
    expect((await tx`select name from public.clients where company_id=${a}`)[0]?.['name']).toBe('CLIENT A');
  }));
  it("ne donne pas accès aux fichiers d’une autre entreprise",async()=>transaction(async(tx,a,b)=>{
    const r=await tx`select public.document_company_access(${a+'/test.pdf'}) as own, public.document_company_access(${b+'/test.pdf'}) as other`;
    expect(r[0]?.['own']).toBe(true);expect(r[0]?.['other']).toBe(false);
  }));
  it("refuse une insertion dans une entreprise étrangère",async()=>transaction(async(tx,a,b)=>{
    await expect(tx.savepoint(async sp=>{await sp`insert into public.clients(company_id,name) values(${b},'Intrusion')`;})).rejects.toMatchObject({code:'42501'});
  }));
  it("refuse un chantier lié à un client d’une autre entreprise",async()=>transaction(async(tx,a,b)=>{
    await tx`reset role`;const foreign=await tx`select id from public.clients where company_id=${b}`;await tx`set local role authenticated`;
    await expect(tx.savepoint(async sp=>{await sp`insert into public.projects(company_id,client_id,code,name) values(${a},${String(foreign[0]?.['id'])},'TEST','Cross tenant')`;})).rejects.toMatchObject({code:'23503'});
  }));
  it("interdit de modifier son abonnement",async()=>transaction(async(tx,a)=>{
    await expect(tx.savepoint(async sp=>{await sp`update public.companies set subscription_status='paid' where id=${a}`;})).rejects.toMatchObject({code:'P0001'});
  }));
});