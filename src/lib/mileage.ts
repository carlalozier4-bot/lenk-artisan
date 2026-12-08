/** Frais kilométriques. Barème fiscal 2026 (revenus 2025) des voitures, service-public.gouv.fr : non revalorisé par rapport à 2025.
 *  Il s'applique au véhicule personnel d'un salarié ou du dirigeant ; un véhicule de la société se valorise en frais réels (€/km). */
export const BAREME_YEAR = 2026;
type Row = { max: number; upTo5000: number; mid: [number, number]; over20000: number };
const CAR: Record<string, Row> = {
  "3": { max: 3, upTo5000: 0.529, mid: [0.316, 1065], over20000: 0.37 },
  "4": { max: 4, upTo5000: 0.606, mid: [0.34, 1330], over20000: 0.407 },
  "5": { max: 5, upTo5000: 0.636, mid: [0.357, 1395], over20000: 0.427 },
  "6": { max: 6, upTo5000: 0.665, mid: [0.374, 1457], over20000: 0.447 },
  "7": { max: 99, upTo5000: 0.697, mid: [0.394, 1515], over20000: 0.47 },
};
const rowFor = (cv: number) => CAR[cv <= 3 ? "3" : cv >= 7 ? "7" : String(Math.floor(cv))]!;
/** Indemnités annuelles pour d km parcourus dans l'année (voiture thermique, hybride ou hydrogène ; +20 % électrique). */
export function bareme(annualKm: number, cv: number, electric = false): number {
  const r = rowFor(cv), d = Math.max(0, annualKm);
  const base = d <= 5000 ? d * r.upTo5000 : d <= 20000 ? d * r.mid[0] + r.mid[1] : d * r.over20000;
  return Math.round(base * (electric ? 1.2 : 1) * 100) / 100;
}
export type TripLike = { id: string; vehicle_id: string; trip_date: string; km: number };
export type VehicleCost = { ownership: "societe" | "personnel"; cv: number; electric: boolean; costPerKm: number };
/** Montant de chaque trajet : barème appliqué au cumul annuel du véhicule (la tranche dépend du total de l'année), réparti au prorata des km. */
export function tripAmounts(trips: TripLike[], vehicles: Map<string, VehicleCost>): Map<string, number> {
  const out = new Map<string, number>();
  const groups = new Map<string, TripLike[]>();
  for (const t of trips) { const k = `${t.vehicle_id}|${t.trip_date.slice(0, 4)}`; groups.set(k, [...(groups.get(k) ?? []), t]); }
  for (const [k, list] of groups) {
    const veh = vehicles.get(k.split("|")[0]!);
    const total = list.reduce((s, t) => s + Number(t.km), 0);
    for (const t of list) {
      if (!veh) { out.set(t.id, 0); continue; }
      const share = total > 0 ? Number(t.km) / total : 0;
      out.set(t.id, Math.round((veh.ownership === "personnel" ? bareme(total, veh.cv, veh.electric) * share : Number(t.km) * veh.costPerKm) * 100) / 100);
    }
  }
  return out;
}

/** Ordre de grandeur des émissions en kg CO2e par km selon l'énergie (voiture ou utilitaire léger, ordres de grandeur de la Base Empreinte ADEME : à affiner avec la consommation réelle). */
export const CO2_KG_PER_KM: Record<string, number> = { diesel: 0.25, essence: 0.23, hybride: 0.12, electrique: 0.02, hydrogene: 0.02, gnv: 0.2 };
export const co2Kg = (km: number, energy: string) => Math.round(km * (CO2_KG_PER_KM[energy] ?? CO2_KG_PER_KM["diesel"]!) * 10) / 10;
