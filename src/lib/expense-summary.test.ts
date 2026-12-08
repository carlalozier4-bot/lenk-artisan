import { describe, expect, it } from 'vitest';
import { stockByProject, summarizeByCategory, summarizeByProject } from './expense-summary';
describe('synthèses dépenses et stock', () => {
  const rows = [{ category: 'Matériaux', amount_ht: 300, project_id: 'p1' }, { category: 'Matériaux', amount_ht: 100, project_id: null }, { category: 'Transport', amount_ht: 100, project_id: 'p1' }];
  it('par catégorie avec parts', () => { const s = summarizeByCategory(rows); expect(s[0]).toMatchObject({ name: 'Matériaux', total: 400 }); expect(s[0]!.share).toBeCloseTo(0.8); });
  it('par chantier, non imputé en dernier, % du budget', () => {
    const s = summarizeByProject(rows, [{ id: 'p1', name: 'Salle de bain', budget_ht: 1000 }]);
    expect(s[0]).toMatchObject({ name: 'Salle de bain', total: 400, pctBudget: 0.4 }); expect(s[1]).toMatchObject({ name: 'Non imputé', total: 100, pctBudget: null });
  });
  it('catégorie vide = Autre', () => expect(summarizeByCategory([{ amount_ht: 5 }])[0]!.name).toBe('Autre'));
  it('stock par chantier : reçu, consommé', () => {
    const s = stockByProject([{ name: 'Colle', quantity: 10, project_id: 'p1' }, { name: 'Colle', quantity: -4, project_id: 'p1' }, { name: 'Vis', quantity: 3, project_id: null }], [{ id: 'p1', name: 'SDB' }]);
    expect(s).toHaveLength(1); expect(s[0]!.items[0]).toEqual({ article: 'Colle', received: 10, consumed: 4 });
  });
});
