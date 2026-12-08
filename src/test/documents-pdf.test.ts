import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { pdfSafe, wrapText } from '@/lib/documents';
describe('PDF', () => {
  it('conserve € et accents', async () => {
    const f = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
    expect(pdfSafe('Total 1 200,00 € — TVA à 20 %', new Set(f.getCharacterSet()))).toBe('Total 1 200,00 € — TVA à 20 %');
  });
  it('coupe aux espaces', () => {
    const out = wrapText('un deux trois quatre', 9, s => s.length);
    expect(out).toEqual(['un deux', 'trois', 'quatre']);
  });
});
import { buildBusinessPDF } from '@/lib/documents';
describe('PDF avec logo', () => {
  it('intègre un logo PNG et ignore un logo corrompu', async () => {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const base = { id: 'c', name: 'Dupont', siret: '12345678900012', address: '1 rue', email: 'a@b.fr', phone: '', tva_regime: 'franchise', franchise_mention: 'TVA non applicable, art. 293 B du CGI', decennale_insurer: '', decennale_policy: '', rc_pro_policy: '', qualibat_number: '', bank_name: '', iban: '', bic: '' };
    const row = { id: 'q', company_id: 'c', name: 'Devis', number: 'DEV-1', lines: [{ name: 'A', quantity: 1, unitPrice: 10, progress: 100, previousProgress: 0, vatRate: 0 }], total_ht: 10 };
    const good = await buildBusinessPDF({ ...base, logo_data: png } as never, row as never, 'Devis');
    const bad = await buildBusinessPDF({ ...base, logo_data: 'data:image/png;base64,@@@' } as never, row as never, 'Devis');
    expect(good.byteLength).toBeGreaterThan(bad.byteLength);
  });
});
