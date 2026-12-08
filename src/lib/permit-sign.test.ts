import { describe, expect, it } from 'vitest';
import { checkPanelSize, missingMentions } from './permit-sign';
describe('panneau d’affichage du permis', () => {
  it('A4 trop petit', () => expect(checkPanelSize(21, 29.7).ok).toBe(false));
  it('A1 trop petit (59,4 cm)', () => expect(checkPanelSize(59.4, 84.1).ok).toBe(false));
  it('A0 conforme', () => expect(checkPanelSize(84.1, 118.9).ok).toBe(true));
  it('80 × 80 accepté, 79 refusé', () => { expect(checkPanelSize(80, 80).ok).toBe(true); expect(checkPanelSize(79, 120).ok).toBe(false); });
  it('dimensions invalides', () => expect(checkPanelSize(0, 100).ok).toBe(false));
  it('liste les mentions manquantes', () => {
    const m = missingMentions({ name: 'Extension', notes: 'Permis: PC 069 123 26 A0001; Surface: 25 m²' }, 'M. Dupont');
    expect(m.some(x => x.includes('Hauteur'))).toBe(true);
    expect(m.some(x => x.includes('Numéro du permis'))).toBe(false);
    expect(m.some(x => x.includes('Surface de plancher'))).toBe(false);
  });
  it('tout renseigné', () => expect(missingMentions({ name: 'X', notes: 'Permis: PC1; Date du permis: 01/01/2026; Terrain: 400 m²; Surface: 20; Hauteur: 5; Mairie: Lyon' }, 'A')).toEqual([]));
});
import { PDFDocument } from 'pdf-lib';
import { scalePDFToSize } from './documents';
describe('agrandissement du panneau', () => {
  it('produit une page A0 (84,1 × 118,9 cm)', async () => {
    const src = await PDFDocument.create(); src.addPage([595, 842]).drawText('Panneau');
    const out = await PDFDocument.load(await scalePDFToSize(await src.save(), 84.1, 118.9));
    const { width, height } = out.getPage(0).getSize();
    expect(Math.round(width / 28.3465 * 10) / 10).toBe(84.1);
    expect(Math.round(height / 28.3465 * 10) / 10).toBe(118.9);
  });
});
