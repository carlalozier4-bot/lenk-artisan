import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { buildCiiXml, embedFacturx, fxItems, fxWarnings, unitCode, type FxInvoice } from '@/lib/facturx';
const co = { name: 'test lenkos', siret: '98539820500015', address: '12 rue des Artisans, 69000 Lyon', email: 'a@b.fr' };
const cl = { id: '1', name: 'Bernard & Fils', siret: '12345678200010', address: '8 avenue Foch, 69100 Villeurbanne', city: '', email: '', client_type: 'professionnel' };
const inv: FxInvoice = { number: 'FAC-2026-T0003', name: 'Test', issue_date: '2026-11-17', due_date: '2026-12-17', total_ht: 1500, vat_amount: 300, total_ttc: 1800, lines: [{ name: 'Cloisons', unit: 'm²', quantity: 50, unitPrice: 30, progress: 100, previousProgress: 0, vatRate: 20 }] };
describe('facturx', () => {
  it('construit un XML CII EN 16931 cohérent', () => {
    const { xml, summary } = buildCiiXml(co, cl, inv);
    expect(summary).toBe(false);
    expect(xml).toContain('urn:cen.eu:en16931:2017'); expect(xml).toContain('<ram:TypeCode>380</ram:TypeCode>');
    expect(xml).toContain('unitCode="MTK">50'); expect(xml).toContain('<ram:GrandTotalAmount>1800.00'); expect(xml).toContain('<ram:DuePayableAmount>1800.00');
    expect(xml).toContain('Bernard &amp; Fils'); expect(xml).toContain('<ram:PostcodeCode>69100');
  });
  it('replie sur une ligne récapitulative si les lignes ne collent pas aux totaux', () => {
    const r = fxItems({ ...inv, total_ht: 1600, vat_amount: 320, total_ttc: 1920 });
    expect(r.summary).toBe(true); expect(r.items[0]!.net).toBe(1600);
  });
  it('avertit si pas de TVA intracommunautaire', () => { expect(fxWarnings(co, inv, false).join()).toMatch(/TVA/); });
  it('codes unité', () => { expect(unitCode('h')).toBe('HUR'); expect(unitCode('pièce')).toBe('C62'); });
  it('intègre le XML dans le PDF', async () => {
    const base = await PDFDocument.create(); base.addPage([595, 842]);
    const out = await embedFacturx(await base.save(), buildCiiXml(co, cl, inv).xml, 'Facture');
    const text = Buffer.from(out).toString('latin1');
    expect(text).toContain('factur-x.xml'); expect(text).toContain('/AFRelationship /Data'); expect(text).toContain('pdfaid:part');
    await expect(PDFDocument.load(out)).resolves.toBeTruthy();
  });
});
