// @vitest-environment node
import postgres from 'postgres';
import { describe, it, expect } from 'vitest';
const connection = process.env['SUPABASE_DB_URL'];
describe.skipIf(!connection)('Protection des chemins documentaires', () => {
  it('lie le chemin au company_id et refuse les traversées', async () => {
    if (!connection) return;
    const sql = postgres(connection, { max: 1 });
    try {
      const company = '11111111-1111-1111-1111-111111111111';
      const other = '22222222-2222-2222-2222-222222222222';
      const result = await sql`select public.company_document_path_matches(${company}::uuid,${company + '/factures/test.pdf'}) as own, public.company_document_path_matches(${company}::uuid,${other + '/test.pdf'}) as foreign, public.company_document_path_matches(${company}::uuid,${company + '/../test.pdf'}) as traversal, public.company_document_path_matches(${company}::uuid,${company + '/%2e%2e/test.pdf'}) as encoded`;
      expect(result[0]).toEqual({ own: true, foreign: false, traversal: false, encoded: false });
    } finally { await sql.end(); }
  });
  it('ne laisse pas un dossier étranger verrouiller un fichier', async () => {
    if (!connection) return;
    const sql = postgres(connection, { max: 1 }); const rollback = new Error('rollback');
    try {
      await sql.begin(async tx => {
        const a = await tx`insert into public.companies(owner_id,name) values(${crypto.randomUUID()},'TEST STORAGE A') returning id`;
        const b = await tx`insert into public.companies(owner_id,name) values(${crypto.randomUUID()},'TEST STORAGE B') returning id`;
        const company = String(a[0]?.['id']), other = String(b[0]?.['id']);
        await expect(tx.savepoint(async sp => { await sp`insert into public.signature_dossiers(company_id,name,document_path) values(${company},'Cross-company',${other + '/test.pdf'})`; })).rejects.toMatchObject({ code: '23514' });
        await tx`insert into public.signature_dossiers(company_id,name,document_path) values(${company},'Own document',${company + '/test.pdf'})`;
        // Evaluate the deployed function's SELECT as the test role, without
        // granting it access to a security-definer RPC solely for tests.
        const definition = await tx`select prosrc from pg_proc where oid='public.company_document_locked(text)'::regprocedure`;
        const query = String(definition[0]?.['prosrc']).replace(/\b_path\b/g, '$1');
        expect((await tx.unsafe(query, [company + '/test.pdf']))[0]?.['exists']).toBe(true);
        expect((await tx.unsafe(query, [other + '/test.pdf']))[0]?.['exists']).toBe(false);
        throw rollback;
      });
    } catch (e) { if (e !== rollback) throw e; } finally { await sql.end(); }
  });
});