/** Registre de déchets de chantier : règles pures (tri 7 flux, déchets dangereux, totaux). */
export const WASTE_FLUXES = ["Papier / carton", "Métal", "Plastique", "Verre", "Bois", "Fraction minérale (inertes)", "Plâtre", "Autre non dangereux"] as const;
export const DANGEROUS_STATUSES = ["Visa en attente", "Traçabilité conforme"] as const;
export type WasteUnit = "kg" | "tonne";
export type WasteKind = "flux" | "dangereux";

export type WasteLine = { id: string; kind: WasteKind; date: string; projectId: string | null; nature: string; ced: string; quantity: number; unit: WasteUnit; center: string; bordereau: string; status: string; costHt: number };

const str = (v: unknown) => (typeof v === "string" ? v : "");
type RawRow = { id: string; name: string; category?: string | null; status?: string | null; quantity?: number | string | null; amount_ht?: number | string | null; entry_date?: string | null; project_id?: string | null; details?: unknown };

/** Convertit une ligne de la table `waste_bsdd` en ligne de registre. Les anciennes lignes sans catégorie sont lues comme « tri 7 flux ». */
export function toWasteLine(r: RawRow): WasteLine {
  const d = r.details && typeof r.details === "object" && !Array.isArray(r.details) ? (r.details as Record<string, unknown>) : {};
  return {
    id: r.id, kind: r.category === "dangereux" ? "dangereux" : "flux", date: (r.entry_date ?? "").slice(0, 10), projectId: r.project_id ?? null,
    nature: r.name, ced: str(d["ced"]), quantity: Number(r.quantity ?? 0), unit: d["unit"] === "tonne" ? "tonne" : "kg",
    center: str(d["center"]), bordereau: str(d["bordereau"]), status: r.status ?? "", costHt: Number(r.amount_ht ?? 0),
  };
}

export const toTonnes = (l: Pick<WasteLine, "quantity" | "unit">) => (l.unit === "tonne" ? l.quantity : l.quantity / 1000);

/** Points à corriger : un déchet dangereux ou un amiante sans bordereau, un CED manquant, un visa non revenu. */
export function wasteIssues(l: WasteLine): string[] {
  const out: string[] = [];
  if (!l.bordereau.trim()) out.push(l.kind === "dangereux" ? "bordereau (BSDA / Trackdéchets) manquant" : "bon de pesée ou de dépôt manquant");
  if (l.kind === "dangereux" && !/^\d{2} \d{2} \d{2}\*?$/.test(l.ced.trim())) out.push("code déchet (CED) à vérifier, ex. 17 06 05*");
  if (l.kind === "dangereux" && l.status === "Visa en attente") out.push("visa du destinataire en attente");
  if (!l.center.trim()) out.push("centre de traitement non renseigné");
  return out;
}

export function wasteSummary(lines: WasteLine[]) {
  const sum = (xs: WasteLine[]) => xs.reduce((s, l) => s + toTonnes(l), 0);
  const byProject = new Map<string, { tonnes: number; costHt: number; count: number }>();
  for (const l of lines) {
    const k = l.projectId ?? "depot";
    const cur = byProject.get(k) ?? { tonnes: 0, costHt: 0, count: 0 };
    byProject.set(k, { tonnes: cur.tonnes + toTonnes(l), costHt: cur.costHt + l.costHt, count: cur.count + 1 });
  }
  const dangerous = lines.filter((l) => l.kind === "dangereux");
  return { count: lines.length, tonnes: sum(lines), dangerousTonnes: sum(dangerous), dangerousCount: dangerous.length, pendingVisas: dangerous.filter((l) => l.status === "Visa en attente").length, costHt: lines.reduce((s, l) => s + l.costHt, 0), byProject };
}
