// @vitest-environment node
import postgres from 'postgres';
import { describe,it,expect } from 'vitest';
const connection=process.env['SUPABASE_DB_URL'];
describe.skipIf(!connection)('Projection portail chantier',()=>{
 it('limite les documents au client, chantier et entreprise du lien et exclut les brouillons',async()=>{if(!connection)return;const sql=postgres(connection,{max:1});try{const result=await sql`select prosrc from pg_proc where oid='public.read_client_portal(text)'::regprocedure`;const source=String(result[0]?.['prosrc']);expect(source).toContain('revoked_at IS NULL AND expires_at>now()');expect(source).toContain('i.company_id=access.company_id AND i.project_id=access.project_id AND i.client_id=p.client_id');expect(source).toContain('i.issue_date IS NOT NULL AND i.portal_visible');expect(source).toContain('ph.shared');const rights=await sql`select has_table_privilege('anon','public.client_portal_links','SELECT') as anon, has_table_privilege('anon','public.site_log_photos','SELECT') as photos`;expect(rights[0]).toEqual({anon:false,photos:false});}finally{await sql.end();}});
});