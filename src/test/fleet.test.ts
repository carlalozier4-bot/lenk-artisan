import { describe, expect, it } from "vitest";
import { searchCatalog, FLEET_CATALOG } from "@/lib/fleet-catalog";
import { analyse, netAnnual, rentalRatio12 } from "@/lib/fleet-roi";
import { bareme, tripAmounts } from "@/lib/mileage";

describe("catalogue BTP", () => {
  it("retrouve un modèle sans accent ni ordre", () => {
    expect(searchCatalog("master renault")[0]).toMatchObject({ brand: "Renault", model: "Master" });
    expect(searchCatalog("mini pelle kubota").every((c) => c.brand === "Kubota")).toBe(true);
    expect(searchCatalog("caces r486").length).toBe(0);
    expect(searchCatalog("nacelle", "engin").length).toBeGreaterThan(3);
  });
  it("n'a pas de doublon marque/modèle/catégorie", () => {
    const keys = FLEET_CATALOG.map((c) => `${c.brand}|${c.model}|${c.category}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
describe("rentabilité et revente", () => {
  const base = { price: 30000, purchaseOn: "2024-11-15", annualBenefit: 14000, annualCosts: 4000, resaleValueNow: null, depreciationRate: 15 };
  it("calcule l'économie nette et le retour sur investissement", () => {
    expect(netAnnual(base)).toBe(10000);
    const r = analyse(base, "2026-11-15");
    expect(r.paybackYears).toBe(3);
    expect(r.paybackDate).toBe("2027-11-15");
    expect(r.cumulatedNet).toBeGreaterThan(19000);
    expect(r.paidBackPct).toBeGreaterThan(60);
  });
  it("trouve une fenêtre de revente sans perte globale puis un meilleur moment", () => {
    const r = analyse(base, "2026-11-15");
    expect(r.breakEvenSaleYears).not.toBeNull();
    expect(r.bestGain).toBeGreaterThan(0);
    expect(r.bestSaleYears!).toBeGreaterThanOrEqual(r.breakEvenSaleYears!);
  });
  it("ne promet rien quand le matériel ne rapporte pas", () => {
    const r = analyse({ ...base, annualBenefit: 2000 }, "2026-11-15");
    expect(r.paybackYears).toBeNull();
    expect(r.breakEvenSaleYears).toBeNull();
  });
  it("ratio de location sur 12 mois et seuil en jours", () => {
    const r = rentalRatio12({ dailyRental: 165, daysPerYear: 60, price: 28000, annualCosts: 2400 });
    expect(r.rentalPerYear).toBe(9900);
    expect(r.ownershipPerYear).toBe(30400);
    expect(r.ratio).toBe(0.33);
    expect(r.thresholdDays).toBe(185);
  });
});
describe("frais kilométriques", () => {
  it("applique le barème 2026 par tranche", () => {
    expect(bareme(4000, 5)).toBe(2544);
    expect(bareme(10000, 5)).toBe(4965);
    expect(bareme(25000, 5)).toBe(10675);
    expect(bareme(4000, 5, true)).toBe(3052.8);
    expect(bareme(1000, 2)).toBe(529);
    expect(bareme(1000, 9)).toBe(697);
  });
  it("répartit le barème annuel entre les trajets, et valorise les véhicules société au €/km", () => {
    const veh = new Map([["p", { ownership: "personnel" as const, cv: 5, electric: false, costPerKm: 0 }], ["s", { ownership: "societe" as const, cv: 5, electric: false, costPerKm: 0.3 }]]);
    const a = tripAmounts([{ id: "1", vehicle_id: "p", trip_date: "2026-03-01", km: 1000 }, { id: "2", vehicle_id: "p", trip_date: "2026-04-01", km: 3000 }, { id: "3", vehicle_id: "s", trip_date: "2026-04-01", km: 100 }], veh);
    expect(a.get("1")! + a.get("2")!).toBeCloseTo(2544, 1);
    expect(a.get("3")).toBe(30);
  });
});
