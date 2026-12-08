import type { BusinessRow } from "@/types/btp";
import type { FleetKind } from "./fleet-catalog";
import type { RoiInput } from "./fleet-roi";

export type FleetTable = "vehicles" | "equipment";
export type FleetItem = { table: FleetTable; row: BusinessRow; kind: FleetKind; mode: "owned" | "rented"; d: Record<string, unknown> };
export type RentalInvoice = { path: string; name: string; number: string; date: string; amountHt: number };

export const detailsOf = (r: BusinessRow): Record<string, unknown> => (typeof r.details === "object" && r.details !== null && !Array.isArray(r.details) ? (r.details as Record<string, unknown>) : {});
export const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
export const text = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export function toItem(table: FleetTable, row: BusinessRow): FleetItem {
  const d = detailsOf(row);
  const kind: FleetKind = table === "vehicles" ? "vehicule" : d["kind"] === "materiel" ? "materiel" : "engin";
  return { table, row, kind, mode: d["mode"] === "rented" ? "rented" : "owned", d };
}
export function invoicesOf(d: Record<string, unknown>): RentalInvoice[] {
  try {
    const raw = JSON.parse(text(d["invoices"]) || "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is RentalInvoice => typeof x === "object" && x !== null && typeof (x as RentalInvoice).path === "string") : [];
  } catch { return []; }
}
export function roiInput(it: FleetItem): RoiInput {
  const d = it.d;
  return {
    price: num(it.row.amount_ht), purchaseOn: text(d["purchaseOn"]) || null,
    annualBenefit: num(d["annualBenefit"]), annualCosts: num(d["annualCosts"]),
    resaleValueNow: text(d["resaleNow"]) === "" ? null : num(d["resaleNow"]),
    depreciationRate: text(d["depreciation"]) === "" ? 15 : num(d["depreciation"]),
  };
}
export const kindLabelPlural = { vehicule: "Véhicules", engin: "Engins", materiel: "Matériels" } as const;
