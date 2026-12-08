/** Achats enregistrés sur la fiche article (depuis la lecture IA d'une facture) : historique + dernières valeurs connues. */
export type Purchase = { id: string; date: string; supplier: string; invoiceNumber: string; designation: string; quantity: number; unit: string; unitPriceHt: number; totalHt: number; expenseId: string | null; documentPath: string | null; fileName: string; source: "ia" | "manuel" };
const MAX = 100;
const round2 = (n: number) => Math.round(n * 100) / 100;
export function readPurchases(details: unknown): Purchase[] {
  const d = details && typeof details === "object" && !Array.isArray(details) ? (details as Record<string, unknown>) : {};
  return Array.isArray(d["purchases"]) ? (d["purchases"] as Purchase[]).filter((p) => p && typeof p.id === "string") : [];
}
/** Ajoute (ou remplace, si la même ligne de facture est relue) un achat, et met à jour unité, dernier prix, dernier fournisseur et référence. */
export function applyPurchase(details: unknown, p: Omit<Purchase, "totalHt"> & { reference?: string }): Record<string, unknown> {
  const base = details && typeof details === "object" && !Array.isArray(details) ? { ...(details as Record<string, unknown>) } : {};
  const { reference, ...entry } = p;
  const full: Purchase = { ...entry, totalHt: round2(p.quantity * p.unitPriceHt) };
  const rest = readPurchases(base).filter((x) => x.id !== full.id);
  base["purchases"] = [...rest, full].sort((a, b) => a.date.localeCompare(b.date)).slice(-MAX);
  if (p.unit) base["unit"] = p.unit;
  if (p.unitPriceHt > 0) base["lastUnitPriceHt"] = p.unitPriceHt;
  if (p.supplier) base["lastSupplier"] = p.supplier;
  if (reference && !base["reference"]) base["reference"] = reference;
  return base;
}
