import { describe, expect, it } from 'vitest';
import { documentTotals, labourTotals, stockAfter, whatsappUrl } from '@/lib/operations';
import type { BusinessRow } from '@/types/btp';
const employee: BusinessRow = { id: 'e', company_id: 'a', name: 'Ouvrier', pay_mode: 'hourly', pay_rate: 15, employer_rate: 25 };
const point = (project: string, hours: number): BusinessRow => ({ id: project, company_id: 'a', name: 'Heures', employee_id: 'e', project_id: project, entry_date: '2026-11-05', hours, days: 1 });
describe('Opérations BTP', () => {
  it('conserve le coût et le salaire historiques après changement du contrat', () => {
    const result=labourTotals([{...employee,employer_rate:99,pay_rate:80}],[{...point('p1',2),cost_pay_mode:'hourly',cost_pay_rate:15,cost_employer_rate:30}],'2026-11')[0];
    expect(result?.cost).toBe(60);expect(result?.wage).toBe(30);
  });
  it('cumule toutes les heures multi-chantiers au tarif du contrat', () => {
    const result = labourTotals([employee], [point('p1', 8), point('p2', 6)], '2026-11')[0];
    expect(result?.hours).toBe(14); expect(result?.wage).toBe(210); expect(result?.cost).toBe(350);
  });
  it('calcule le forfait jour indépendamment des heures', () => {
    const result = labourTotals([{ ...employee, pay_mode: 'daily', pay_rate: 120, employer_rate: 200 }], [point('p1', 8), point('p2', 6)], '2026-11')[0];
    expect(result?.wage).toBe(240); expect(result?.cost).toBe(400);
  });
  it('ne réserve pas deux fois la main-d’œuvre déjà payée', () => expect(labourTotals([employee], [{ ...point('p1', 8), payment_status: 'paid' }], '2026-11')[0]?.pending).toBe(0));
  it('exclut les heures étrangères et celles hors période', () => expect(labourTotals([employee], [{ ...point('p1', 8), company_id: 'b' }, { ...point('p2', 6), entry_date: '2026-10-05' }], '2026-11')[0]?.hours).toBe(0));
  it('conserve la TVA sur le HT avant la retenue de 5 %', () => {
    const totals = documentTotals([{ name: 'Travaux', quantity: 1, unitPrice: 100, progress: 100, previousProgress: 0, vatRate: 20 }], 5);
    expect(totals.totalVAT).toBe(20); expect(totals.payableTTC).toBe(114);
  });
  it('refuse une sortie supérieure au stock', () => expect(() => stockAfter(3, -4)).toThrow());
  it('réceptionne puis consomme les quantités physiques', () => expect(stockAfter(stockAfter(3, 5), -2)).toBe(6));
  it('normalise un téléphone français pour WhatsApp', () => expect(whatsappUrl('06 12 34 56 78')).toBe('https://wa.me/33612345678'));
  it('ne crée pas de lien pour un téléphone incomplet', () => expect(whatsappUrl('123')).toBeNull());
});