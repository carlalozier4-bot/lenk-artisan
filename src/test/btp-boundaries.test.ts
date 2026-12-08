import { describe, expect, it } from 'vitest';
import { calculateSituationBilling } from '@/utils/btpCalculations';
const lot = { name: 'Travaux', quantity: 1, unitPrice: 0.01, progress: 50, previousProgress: 0, vatRate: 20 };
describe('Cas limites des situations', () => {
  it('ne facture pas deux centimes sur un marché à un centime', () => {
    const first = calculateSituationBilling([lot], 0);
    const last = calculateSituationBilling([{ ...lot, progress: 100, previousProgress: 50 }], 0);
    expect(first.monthHT + last.monthHT).toBe(0.01);
  });
  it('ne facture rien à 0 %', () => expect(calculateSituationBilling([{ ...lot, progress: 0 }]).payableTTC).toBe(0));
  it('soustrait le HT réellement facturé avant un avenant', () => {
    const result = calculateSituationBilling([{ ...lot, unitPrice: 1200, progress: 100, previousProgress: 50, previousBilledHT: 500 }], 5);
    expect(result.monthHT).toBe(700); expect(result.totalVAT).toBe(140); expect(result.payableTTC).toBe(798);
  });
  it('exige un avoir si un avenant réduit le cumul sous le HT déjà facturé', () => expect(() => calculateSituationBilling([{ ...lot, unitPrice: 400, progress: 100, previousBilledHT: 500 }])).toThrow());
  it('refuse un avancement au-delà de 100 %', () => expect(() => calculateSituationBilling([{ ...lot, progress: 101 }])).toThrow());
  it('refuse un recul de l’avancement', () => expect(() => calculateSituationBilling([{ ...lot, previousProgress: 60 }])).toThrow());
  it('refuse les valeurs non finies', () => expect(() => calculateSituationBilling([{ ...lot, quantity: NaN }])).toThrow());
  it('refuse une retenue supérieure à 5 %', () => expect(() => calculateSituationBilling([{ ...lot, unitPrice: 100 }], 6)).toThrow());
  it('refuse un acompte supérieur au montant exigible', () => expect(() => calculateSituationBilling([{ ...lot, unitPrice: 100, progress: 100 }], 5, 0, 115)).toThrow());
  it('arrondit la TVA par taux avant les déductions', () => {
    const result = calculateSituationBilling([20, 10, 5.5, 0].map(vatRate => ({ ...lot, progress: 100, unitPrice: 100.01, vatRate })), 5, 2, 10);
    expect(result.monthHT).toBe(400.04); expect(result.totalVAT).toBe(35.5);
    expect(result.retentionTTC).toBe(21.78); expect(result.prorataTTC).toBe(8.71); expect(result.payableTTC).toBe(395.05);
  });
});