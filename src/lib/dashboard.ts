/**
 * Calculs du cockpit (onglet « Tableau de Bord » du Sheet) : déboursé sec par composante,
 * marge brute et ratios d'exploitation. Fonctions pures, aucun accès réseau.
 */
export type CostComponentKey = "labour" | "materials" | "rental" | "subcontracting" | "other";

export const COST_COMPONENTS: { key: CostComponentKey; label: string; hint: string }[] = [
  { key: "labour", label: "Main d’œuvre propre (compagnons)", hint: "Pointages aux taux chargés" },
  { key: "materials", label: "Achats matériaux & fournitures", hint: "Factures fournisseurs" },
  { key: "rental", label: "Location d’engins & outillage", hint: "Pelles, nacelles, échafaudages" },
  { key: "subcontracting", label: "Sous-traitance spécialisée", hint: "Lots sous-traités (autoliquidation)" },
  { key: "other", label: "Autres charges directes", hint: "Frais non classés" },
];

/** Classe une dépense par sa catégorie (libellés de la liste « Catégories Trésorerie BTP » du Sheet). */
export function costComponentOf(category: string | null | undefined): CostComponentKey {
  const c = (category ?? "").toLowerCase();
  if (/sous-?trait/.test(c)) return "subcontracting";
  if (/location|engin/.test(c)) return "rental";
  if (/mat[ée]riau|fourniture|achat|consommable|outillage/.test(c)) return "materials";
  return "other";
}

type ExpenseRow = { amount_ht?: number | string | null; category?: string | null; timesheet_id?: unknown };

export type Breakdown = { rows: { key: CostComponentKey; label: string; hint: string; amount: number; share: number }[]; total: number };

export function costBreakdown(expenses: ExpenseRow[], labourHT: number): Breakdown {
  const sums: Record<CostComponentKey, number> = { labour: Math.max(labourHT, 0), materials: 0, rental: 0, subcontracting: 0, other: 0 };
  // Les dépenses issues d'un pointage sont déjà comptées dans la main d'œuvre.
  for (const e of expenses) if (!e.timesheet_id) sums[costComponentOf(e.category)] += Number(e.amount_ht ?? 0);
  const total = Object.values(sums).reduce((s, v) => s + v, 0);
  return {
    total,
    rows: COST_COMPONENTS.filter((c) => c.key !== "other" || sums.other > 0).map((c) => ({ ...c, amount: sums[c.key], share: total > 0 ? sums[c.key] / total : 0 })),
  };
}

export type Tone = "good" | "watch" | "bad" | "none";
export type Ratio = { label: string; value: number | null; tone: Tone; note: string };

/** Ratios d'exploitation et seuils cibles du Sheet (matériaux < 25 % du CA, marge > 35 %). */
export function operatingRatios(revenueHT: number, b: Breakdown): Ratio[] {
  if (revenueHT <= 0) return ["Part matériaux / CA", "Part main d’œuvre / CA", "Sous-traitance / déboursé", "Marge sur coûts directs"].map((label) => ({ label, value: null, tone: "none" as Tone, note: "Aucune facture émise pour le moment" }));
  const get = (k: CostComponentKey) => b.rows.find((r) => r.key === k)?.amount ?? 0;
  const mat = get("materials") / revenueHT, lab = get("labour") / revenueHT;
  const sub = b.total > 0 ? get("subcontracting") / b.total : 0, margin = (revenueHT - b.total) / revenueHT;
  return [
    { label: "Part matériaux / CA", value: mat, tone: mat < 0.25 ? "good" : mat < 0.35 ? "watch" : "bad", note: "Cible : moins de 25 % du CA" },
    { label: "Part main d’œuvre / CA", value: lab, tone: "none", note: "Indicatif, à comparer à vos chantiers passés" },
    { label: "Sous-traitance / déboursé", value: sub, tone: "none", note: "Autoliquidation de TVA pour les lots sous-traités" },
    { label: "Marge sur coûts directs", value: margin, tone: margin > 0.35 ? "good" : margin > 0.2 ? "watch" : "bad", note: "Cible : plus de 35 %" },
  ];
}

export type ProjectCostRow = { name?: string | null; code?: string | null; budget_ht?: number | string | null; billed_ht?: number | string | null; debourse_sec_ht?: number | string | null; remaining_budget_ht?: number | string | null };

/** Chantiers dont le déboursé dépasse le budget : alerte « risque dérapage ». */
export function overrunProjects(rows: ProjectCostRow[]): ProjectCostRow[] {
  return rows.filter((r) => Number(r.remaining_budget_ht ?? 0) < 0);
}
