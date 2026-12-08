/** Analyse des relevés : postes de dépenses et d'encaissements, et totaux calculés par le code (jamais par l'IA). */
export const EXPENSE_POSTS = [
  "Matériaux & fournitures de chantier", "Sous-traitance & intérim", "Salaires & charges sociales", "Carburant", "Véhicules (entretien, leasing, péages)",
  "Assurances professionnelles", "Énergie des locaux (électricité, eau, gaz)", "Loyer & charges de locaux", "Téléphone & internet", "Logiciels & abonnements",
  "Location de matériel & d'engins", "Frais bancaires & financiers", "Impôts, taxes & TVA", "Comptabilité & juridique", "Déplacements & repas",
  "Remboursement d'emprunt", "Cotisations sociales personnelles du dirigeant", "Prélèvements du dirigeant (rémunération, avances, dividendes)", "Dividendes versés aux associés", "Entretien, outillage & petit matériel", "Publicité & communication",
  "TVA payée à l'État (déclaration)", "Impôt sur les bénéfices (IS) & acomptes", "Intérêts d'emprunt", "Achat de matériel, outillage durable & véhicules (immobilisations)", "Crédit-bail & location longue durée", "Formation professionnelle",
  "Mutuelle, prévoyance & caisses BTP (salariés)", "Vêtements de travail & équipements de protection", "Fournitures administratives & documentation", "Cadeaux clients, réceptions & dons", "Amendes & pénalités (non déductibles)",
  "Dépôts de garantie & cautions versés", "Acomptes versés aux fournisseurs", "Virement interne entre mes comptes (sortie)", "Autres dépenses",
] as const;
export const INCOME_POSTS = ["Encaissements clients", "Retenues de garantie libérées", "Acomptes & avances clients", "Subventions & aides", "Apports, prêts & virements internes",
  "Remboursement de TVA (crédit de TVA)", "Déblocage d'emprunt", "Virement interne entre mes comptes (entrée)", "Remboursements & avoirs fournisseurs", "Indemnités d'assurance", "Intérêts & produits financiers", "Cession de matériel ou de véhicule", "Dépôts de garantie récupérés", "Autres recettes"] as const;
export const ALL_POSTS = [...EXPENSE_POSTS, ...INCOME_POSTS] as const;
export type Post = (typeof ALL_POSTS)[number];
export const isIncomePost = (p: string) => (INCOME_POSTS as readonly string[]).includes(p);

export type AnalysisLine = { id: string; kind: "recette" | "achat"; label: string; amountTtc: number; bookedOn: string };
export type PostTotal = { name: string; kind: "recette" | "achat"; total: number; count: number };
export type Remark = { severity: "info" | "attention" | "alerte"; title: string; detail: string };

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Poste par défaut quand l'IA n'a rien proposé ou a proposé un poste inconnu : jamais une invention. */
export function resolvePost(proposed: unknown, kind: "recette" | "achat"): Post {
  const p = typeof proposed === "string" ? proposed : "";
  const found = (ALL_POSTS as readonly string[]).includes(p) ? (p as Post) : null;
  if (found) {
    // Une recette ne peut pas tomber dans un poste de dépense et inversement.
    if (kind === "recette" && !isIncomePost(found)) return "Autres recettes";
    if (kind === "achat" && isIncomePost(found)) return "Autres dépenses";
    return found;
  }
  return kind === "recette" ? "Autres recettes" : "Autres dépenses";
}

/** Totaux par poste à partir des lignes et du poste attribué à chacune. */
export function totalsByPost(lines: AnalysisLine[], mapping: Record<string, string>) {
  const map = new Map<string, PostTotal>();
  const resolved: Record<string, Post> = {};
  for (const l of lines) {
    const post = resolvePost(mapping[l.id], l.kind);
    resolved[l.id] = post;
    const cur = map.get(post) ?? { name: post, kind: l.kind, total: 0, count: 0 };
    cur.total = round2(cur.total + l.amountTtc); cur.count += 1; map.set(post, cur);
  }
  const categories = [...map.values()].sort((a, b) => b.total - a.total);
  const sum = (k: "recette" | "achat") => round2(lines.filter((l) => l.kind === k).reduce((s, l) => s + l.amountTtc, 0));
  return { categories, resolved, expenseTotal: sum("achat"), incomeTotal: sum("recette") };
}

/** Fusionne les totaux de plusieurs analyses (par poste) pour les camemberts et le tableau du bas de page. */
export function mergeCategories(parts: PostTotal[][]): PostTotal[] {
  const map = new Map<string, PostTotal>();
  for (const part of parts) for (const c of part) {
    const cur = map.get(c.name) ?? { name: c.name, kind: c.kind, total: 0, count: 0 };
    cur.total = round2(cur.total + c.total); cur.count += c.count; map.set(c.name, cur);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

/** Part de chaque poste dans le total, arrondie à 0,1 point. */
export function shares(items: { total: number }[]) {
  const sum = items.reduce((s, i) => s + i.total, 0);
  return items.map((i) => (sum > 0 ? Math.round((i.total / sum) * 1000) / 10 : 0));
}

export const normalizeRemarks = (raw: unknown): Remark[] => (Array.isArray(raw) ? raw : []).flatMap((r) => {
  const o = r as Record<string, unknown>;
  const title = typeof o?.["title"] === "string" ? o["title"].trim().slice(0, 140) : "", detail = typeof o?.["detail"] === "string" ? o["detail"].trim().slice(0, 700) : "";
  const severity = o?.["severity"] === "alerte" || o?.["severity"] === "attention" ? o["severity"] : "info";
  return title && detail ? [{ severity, title, detail } as Remark] : [];
}).slice(0, 8);
