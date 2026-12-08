import { describe, expect, it } from "vitest";
import { costBreakdown, costComponentOf, operatingRatios, overrunProjects } from "@/lib/dashboard";

describe("cockpit", () => {
  it("classe les catégories du Sheet", () => {
    expect(costComponentOf("Achats Matériaux")).toBe("materials");
    expect(costComponentOf("Sous-traitance BTP")).toBe("subcontracting");
    expect(costComponentOf("Location Matériel & Engins")).toBe("rental");
    expect(costComponentOf("Frais Généraux & Assurances")).toBe("other");
    expect(costComponentOf(null)).toBe("other");
  });
  it("décompose le déboursé et ignore les dépenses de pointage", () => {
    const b = costBreakdown([
      { amount_ht: 100, category: "Achats Matériaux" },
      { amount_ht: 50, category: "Sous-traitance BTP" },
      { amount_ht: 999, category: "Achats Matériaux", timesheet_id: "t1" },
    ], 50);
    expect(b.total).toBe(200);
    expect(b.rows.find((r) => r.key === "materials")?.share).toBe(0.5);
    expect(b.rows.some((r) => r.key === "other")).toBe(false);
  });
  it("ratios : seuils matériaux 25 % et marge 35 %", () => {
    const b = costBreakdown([{ amount_ht: 200, category: "Achats Matériaux" }], 100);
    const r = operatingRatios(1000, b);
    expect(r[0]).toMatchObject({ value: 0.2, tone: "good" });
    expect(r[3]).toMatchObject({ value: 0.7, tone: "good" });
    expect(operatingRatios(0, b)[0]?.value).toBeNull();
  });
  it("détecte les dérapages de budget", () => {
    expect(overrunProjects([{ name: "A", remaining_budget_ht: -1 }, { name: "B", remaining_budget_ht: 10 }])).toHaveLength(1);
  });
});
