import { ENERGIES, ENTRY_KINDS, GEARBOXES, MAKES, PAYMENT_MODES, SOURCE_CHANNELS } from "./auto";

/** Fiche véhicule issue d'une dictée : valeurs prêtes à pré-remplir le formulaire du livre de police. */
export type VehicleDraft = Record<string, string | number | null>;

const pick = (v: unknown, list: readonly string[]) => (list.includes(String(v)) ? String(v) : "");
const date = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : "");
const money = (v: unknown) => {
  const x = Math.round(Number(v) * 100) / 100;
  return Number.isFinite(x) && x > 0 ? x : null;
};
const text = (v: unknown, max = 200) =>
  String(v ?? "")
    .trim()
    .slice(0, max);

/** Nettoie la réponse de l'IA : listes fermées respectées, dates et montants valides, rien d'inventé. */
export function cleanVehicleDraft(raw: Record<string, unknown>): VehicleDraft {
  const plate = text(raw["plate"], 20).toUpperCase().replace(/\s+/g, "-");
  const vin = text(raw["vin"], 30).toUpperCase().replace(/\s/g, "");
  const km = Math.round(Number(raw["mileage"]));
  return {
    entry_kind: pick(raw["entry_kind"], ENTRY_KINDS) || "Achat VO",
    entry_date: new Date().toISOString().slice(0, 10),
    plate,
    vin,
    make: pick(raw["make"], MAKES),
    model: text(raw["model"], 80),
    version: text(raw["version"], 120),
    first_registration: date(raw["first_registration"]) || null,
    mileage: Number.isFinite(km) && km > 0 ? km : null,
    energy: pick(raw["energy"], ENERGIES),
    gearbox: pick(raw["gearbox"], GEARBOXES),
    source_channel: pick(raw["source_channel"], SOURCE_CHANNELS),
    supplier_identity: text(raw["supplier_identity"]),
    purchase_payment: pick(raw["purchase_payment"], PAYMENT_MODES),
    purchase_price: money(raw["purchase_price"]),
    asking_price: money(raw["asking_price"]),
    ct_date: date(raw["ct_date"]) || null,
    status: "En stock - Dispo",
    notes: text(raw["notes"], 1000),
  };
}
