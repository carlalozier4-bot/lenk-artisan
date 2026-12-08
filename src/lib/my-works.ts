import type { Ouvrage } from "./ouvrages-catalog";
import type { BusinessRow } from "@/types/btp";

export const WORK_UNITS = ["m²", "ml", "m³", "u", "forfait", "h", "kg", "jour"] as const;
export const VAT_RATES = [5.5, 10, 20] as const;
export type WorkValues = { name: string; corps: string; unit: string; unitPrice: number; labourHours: number; materialCost: number; vatRate: 5.5 | 10 | 20; priceDate: string; baseKey?: string };

const num = (v: unknown, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const today = () => new Date().toISOString().slice(0, 10);

/** Lit une ligne de la table « works » (mes ouvrages), avec des valeurs par défaut pour les anciennes lignes. */
export function workValues(row: BusinessRow): WorkValues {
  const d = row.details && typeof row.details === "object" && !Array.isArray(row.details) ? (row.details as Record<string, unknown>) : {};
  const vat = num(d["vatRate"], 20);
  return {
    name: row.name, corps: row.category || "Mes ouvrages", unit: typeof d["unit"] === "string" ? d["unit"] : "",
    unitPrice: num(row.amount_ht), labourHours: Math.max(0, num(d["labourHours"])), materialCost: Math.max(0, num(d["materialCost"])),
    vatRate: vat === 5.5 || vat === 10 ? vat : 20, priceDate: typeof d["priceDate"] === "string" ? d["priceDate"] : String(row.created_at ?? "").slice(0, 10),
    ...(typeof d["baseKey"] === "string" && d["baseKey"] ? { baseKey: d["baseKey"] } : {}),
  };
}

/** Valeurs à enregistrer (colonnes et détails) pour un ouvrage personnel. */
export function workPayload(v: WorkValues) {
  const money = (n: number) => Math.round(Math.max(0, n) * 100) / 100;
  return {
    name: v.name.trim(), category: v.corps.trim() || "Mes ouvrages", amount: money(v.unitPrice), quantity: 1,
    details: { unit: v.unit, labourHours: Math.round(Math.max(0, v.labourHours) * 100) / 100, materialCost: money(v.materialCost), vatRate: v.vatRate, priceDate: v.priceDate || today(), ...(v.baseKey ? { baseKey: v.baseKey } : {}) },
  };
}

/** Un ouvrage personnel sous la forme attendue par le chiffrage et les devis. */
export function toOuvrage(row: BusinessRow): Ouvrage {
  const v = workValues(row);
  return { id: row.id, corps: "Mes ouvrages", name: v.name, unit: v.unit, unitPrice: v.unitPrice, labourHours: v.labourHours, materialCost: v.materialCost, vatRate: v.vatRate, steps: [] };
}

/** Révision de prix (matières premières qui bougent) : pourcentages sur les matériaux et sur le prix de vente. */
export function revise(v: WorkValues, materialsPct: number, pricePct: number, date = today()): WorkValues {
  const r = (n: number, p: number) => Math.round(n * (1 + p / 100) * 100) / 100;
  return { ...v, materialCost: r(v.materialCost, materialsPct), unitPrice: r(v.unitPrice, pricePct), priceDate: date };
}

/** Prix plus vieux que ce nombre de jours : à vérifier. */
export const STALE_DAYS = 180;
export function isStale(priceDate: string, now = new Date()) {
  const t = new Date(priceDate).getTime();
  return Number.isFinite(t) && (now.getTime() - t) / 86_400_000 > STALE_DAYS;
}

/** Identité stable d'un ouvrage du catalogue intégré (ne dépend pas de sa position dans la liste). */
export const baseKeyOf = (o: Pick<Ouvrage, "corps" | "name">) => `${o.corps}|${o.name}`;

export type CatalogueItem = Ouvrage & { origin: "standard" | "modifie" | "perso"; rowId?: string; baseKey?: string; priceDate: string };

/**
 * Catalogue vu par l'utilisateur : les ouvrages intégrés, avec ses prix à lui quand il les a modifiés,
 * ses propres ouvrages ajoutés placés en premier pour les retrouver aussitôt.
 */
export function mergeCatalogue(standard: Ouvrage[], rows: BusinessRow[]): CatalogueItem[] {
  const overrides = new Map<string, { row: BusinessRow; v: WorkValues }>();
  const own: { row: BusinessRow; v: WorkValues }[] = [];
  for (const row of rows) {
    const v = workValues(row);
    if (v.baseKey) overrides.set(v.baseKey, { row, v }); else own.push({ row, v });
  }
  const std = standard.map((o): CatalogueItem => {
    const key = baseKeyOf(o), ov = overrides.get(key);
    if (!ov) return { ...o, origin: "standard", baseKey: key, priceDate: "" };
    return { ...o, name: ov.v.name || o.name, corps: ov.v.corps || o.corps, unit: ov.v.unit || o.unit, unitPrice: ov.v.unitPrice, labourHours: ov.v.labourHours, materialCost: ov.v.materialCost, vatRate: ov.v.vatRate, origin: "modifie", rowId: ov.row.id, baseKey: key, priceDate: ov.v.priceDate };
  });
  const mine = own.map(({ row, v }): CatalogueItem => ({ ...toOuvrage(row), corps: v.corps, origin: "perso", rowId: row.id, priceDate: v.priceDate }));
  return [...mine, ...std];
}

/** Valeurs modifiables d'une ligne du catalogue. */
export const itemValues = (i: CatalogueItem): WorkValues => ({ name: i.name, corps: i.corps, unit: i.unit, unitPrice: i.unitPrice, labourHours: i.labourHours, materialCost: i.materialCost, vatRate: i.vatRate, priceDate: i.priceDate, ...(i.baseKey ? { baseKey: i.baseKey } : {}) });
