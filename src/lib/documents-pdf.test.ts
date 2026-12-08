import { describe, it, expect } from "vitest";
import { buildBusinessPDF } from "./documents";

describe('avoir et panneau', () => {
  const company: any = { id: 'c', name: 'Ent', siret: '1', address: 'a', email: 'e', phone: 'p', tva_regime: 'franchise', franchise_mention: 'TVA non applicable, art. 293 B du CGI' };
  it('génère un avoir sans erreur (prix négatifs)', async () => {
    const b = await buildBusinessPDF(company, { id: 'a', company_id: 'c', name: 'Avoir', number: 'AV-1', kind: 'Avoir', total_ht: -100, lines: [{ name: 'x', quantity: 1, unitPrice: -100, progress: 100, vatRate: 0 }] } as any, 'Avoir');
    expect(b.length).toBeGreaterThan(500);
  });
  it('génère un panneau de chantier', async () => {
    const b = await buildBusinessPDF(company, { id: 'p', company_id: 'c', name: 'Chantier', code: 'CH-1', notes: 'Permis : PC 1 ; Architecte : X' } as any, 'Panneau de chantier');
    expect(b.length).toBeGreaterThan(500);
  });
});

describe('détail des étapes sur le devis', () => {
  it('génère un devis avec étapes sans erreur', async () => {
    const company: any = { id: 'c', name: 'Ent', siret: '1', address: 'a', email: 'e', phone: 'p', tva_regime: 'franchise', franchise_mention: 'TVA non applicable, art. 293 B du CGI' };
    const b = await buildBusinessPDF(company, { id: 'q', company_id: 'c', name: 'Devis', number: 'DEV-1', kind: 'Devis', total_ht: 1360, lines: [{ name: 'Carrelage sol', unit: 'm²', quantity: 20, unitPrice: 68, vatRate: 0, steps: ['Dépose ancien carrelage', 'Ragréage', 'Pose de la colle', 'Pose des carreaux', 'Joints'] }] } as any, 'Devis');
    expect(b.length).toBeGreaterThan(800);
  });
});
