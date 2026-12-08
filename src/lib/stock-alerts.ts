/** Recherche dans le stock et seuils d'alerte de baisse de stock (réglés par article par l'utilisateur). */
export type StockRow = { id: string; name: string; category?: string | undefined; quantity?: number | undefined; details?: unknown };

/** Minuscules, sans accents ni espaces multiples : « Câble  ÉLECTRIQUE » = « cable electrique ». */
export const normalizeText = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Seuil d'alerte réglé sur l'article (null = aucune alerte). */
export function thresholdOf(details: unknown): number | null {
  if (!details || typeof details !== "object") return null;
  const v = Number((details as Record<string, unknown>)["alertThreshold"]);
  return Number.isFinite(v) && v > 0 ? v : null;
}

const DETAIL_KEYS = ["reference", "brand", "lastSupplier", "location", "barcode", "unit"];
/** Texte cherchable d'un article : nom, type, notes, référence, marque, fournisseur, emplacement, code-barres. */
export function searchText(r: StockRow & { notes?: string | undefined }): string {
  const d = r.details && typeof r.details === "object" ? (r.details as Record<string, unknown>) : {};
  return [r.name, r.category, r.notes, ...DETAIL_KEYS.map((k) => d[k])].filter((v) => typeof v === "string" && v).join(" ");
}
/** Tous les mots tapés doivent se retrouver dans la fiche de l'article (ordre libre). */
export function filterStock<T extends StockRow>(rows: T[], query: string, category = ""): T[] {
  const words = normalizeText(query).split(" ").filter(Boolean);
  return rows.filter((r) => {
    if (!words.length) return !category || r.category === category;
    const hay = normalizeText(searchText(r));
    return words.every((w) => hay.includes(w));
  });
}

export type StockLevel = "ok" | "low" | "out";
export function stockLevel(row: StockRow): StockLevel {
  const t = thresholdOf(row.details), q = Number(row.quantity ?? 0);
  if (t === null) return "ok";
  if (q <= 0) return "out";
  return q <= t ? "low" : "ok";
}

/** Articles sous leur seuil, les ruptures d'abord puis les plus bas par rapport à leur seuil. */
export function lowStock<T extends StockRow>(rows: T[]): (T & { threshold: number; level: "low" | "out" })[] {
  const out: (T & { threshold: number; level: "low" | "out" })[] = [];
  for (const r of rows) {
    const level = stockLevel(r), threshold = thresholdOf(r.details);
    if (level !== "ok" && threshold !== null) out.push({ ...r, threshold, level });
  }
  return out.sort((a, b) => (a.level === b.level ? Number(a.quantity ?? 0) / a.threshold - Number(b.quantity ?? 0) / b.threshold : a.level === "out" ? -1 : 1));
}
