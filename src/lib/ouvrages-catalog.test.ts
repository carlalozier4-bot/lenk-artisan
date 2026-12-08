import { describe, it, expect } from 'vitest';
import { OUVRAGES, CORPS_DETAT, searchOuvrages } from './ouvrages-catalog';
describe('bibliothèque d’ouvrages', () => {
  it('est complète et cohérente', () => {
    expect(OUVRAGES.length).toBeGreaterThan(120); expect(CORPS_DETAT.length).toBeGreaterThanOrEqual(10);
    for (const o of OUVRAGES) { expect(o.name.length).toBeGreaterThan(3); expect(o.unitPrice).toBeGreaterThan(0); expect([5.5, 10, 20]).toContain(o.vatRate); expect(o.unit).not.toBe(''); }
    expect(new Set(OUVRAGES.map(o => o.id)).size).toBe(OUVRAGES.length);
  });
  it('recherche sans accent, par mot et corps d’état', () => {
    expect(searchOuvrages('electricite prise').some(o => o.name.includes('Prise'))).toBe(true);
    expect(searchOuvrages('', 'Peinture & finitions').every(o => o.corps === 'Peinture & finitions')).toBe(true);
    expect(searchOuvrages('zzzzzz')).toEqual([]);
  });
});

describe('étapes de réalisation', () => {
  it('le carrelage sol détaille dépose, colle, pose et joints', () => {
    const o = OUVRAGES.find(x => x.name.startsWith('Carrelage sol'))!;
    const txt = o.steps.join(' ').toLowerCase();
    expect(txt).toContain('dépose'); expect(txt).toContain('colle'); expect(txt).toContain('joints');
    expect(o.steps.length).toBeGreaterThanOrEqual(5);
  });
  it('chaque ouvrage a des étapes, sauf les forfaits divers', () => {
    for (const o of OUVRAGES) { if (o.corps === 'Divers & forfaits') expect(o.steps).toEqual([]); else expect(o.steps.length).toBeGreaterThanOrEqual(3); }
  });
});
