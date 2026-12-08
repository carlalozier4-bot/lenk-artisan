type Row = { id?: string; name?: string | null; category?: string | null; quantity?: unknown; amount_ht?: unknown; project_id?: unknown; [k: string]: unknown };
const money = (n: number) => Math.round(n * 100) / 100;

/** Total HT par catégorie, avec la part de chaque catégorie, du plus gros au plus petit. */
export function summarizeByCategory(rows: Row[]) {
  const totals = new Map<string, number>();
  for (const r of rows) { const k = r.category || 'Autre'; totals.set(k, (totals.get(k) ?? 0) + Number(r.amount_ht ?? 0)); }
  const sum = [...totals.values()].reduce((a, b) => a + b, 0);
  return [...totals].map(([name, total]) => ({ name, total: money(total), share: sum > 0 ? total / sum : 0 })).sort((a, b) => b.total - a.total);
}

/** Dépenses imputées à chaque chantier (« Non imputé » pour le reste), comparées au budget HT. */
export function summarizeByProject(rows: Row[], projects: { id: string; name: string; budget_ht?: unknown }[]) {
  const totals = new Map<string, number>();
  for (const r of rows) { const k = typeof r.project_id === 'string' && r.project_id ? r.project_id : ''; totals.set(k, (totals.get(k) ?? 0) + Number(r.amount_ht ?? 0)); }
  return [...totals].map(([id, total]) => {
    const p = projects.find(x => x.id === id), budget = Number(p?.budget_ht ?? 0);
    return { id, name: id ? (p?.name ?? 'Dossier supprimé') : 'Non imputé', total: money(total), budget, pctBudget: budget > 0 ? total / budget : null };
  }).sort((a, b) => (a.id === '' ? 1 : b.id === '' ? -1 : b.total - a.total));
}

/** Mouvements de stock regroupés par chantier : quantités reçues sur chantier, consommées, et solde. */
export function stockByProject(movements: Row[], projects: { id: string; name: string }[]) {
  const map = new Map<string, Map<string, { received: number; consumed: number }>>();
  for (const m of movements) {
    if (typeof m.project_id !== 'string' || !m.project_id) continue;
    const items = map.get(m.project_id) ?? new Map(), name = String(m.name ?? 'Article'), cur = items.get(name) ?? { received: 0, consumed: 0 }, q = Number(m.quantity ?? 0);
    if (q > 0) cur.received += q; else cur.consumed += -q;
    items.set(name, cur); map.set(m.project_id, items);
  }
  return [...map].map(([id, items]) => ({ id, name: projects.find(p => p.id === id)?.name ?? 'Dossier', items: [...items].map(([article, v]) => ({ article, ...v })).sort((a, b) => a.article.localeCompare(b.article, 'fr')) })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}
