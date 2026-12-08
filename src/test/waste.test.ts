import { describe, expect, it } from "vitest";
import { toWasteLine, toTonnes, wasteIssues, wasteSummary } from "@/lib/waste";

const row = (o: Record<string, unknown>) => toWasteLine({ id: "1", name: "Bois", quantity: 1, amount_ht: 0, entry_date: "2026-09-02", ...o } as never);
describe("registre déchets", () => {
  it("convertit kg et tonnes", () => { expect(toTonnes(row({ quantity: 180, details: { unit: "kg" } }))).toBeCloseTo(0.18); expect(toTonnes(row({ quantity: 4.5, details: { unit: "tonne" } }))).toBe(4.5); });
  it("lit une ancienne ligne comme tri 7 flux", () => { expect(row({}).kind).toBe("flux"); });
  it("signale amiante sans bordereau, CED invalide et visa en attente", () => {
    const l = row({ category: "dangereux", status: "Visa en attente", details: { ced: "17 06", center: "ISDD" } });
    expect(wasteIssues(l)).toHaveLength(3);
    expect(wasteIssues(row({ category: "dangereux", status: "Traçabilité conforme", details: { ced: "17 06 05*", center: "ISDD", bordereau: "BSDA-1" } }))).toEqual([]);
  });
  it("totalise par chantier et en tonnes", () => {
    const s = wasteSummary([row({ project_id: "p1", quantity: 1000, amount_ht: 100, details: { unit: "kg" } }), row({ id: "2", project_id: "p1", quantity: 2, amount_ht: 50, details: { unit: "tonne" } }), row({ id: "3", category: "dangereux", status: "Visa en attente", quantity: 500, details: { unit: "kg" } })]);
    expect(s.tonnes).toBeCloseTo(3.5); expect(s.byProject.get("p1")).toEqual({ tonnes: 3, costHt: 150, count: 2 }); expect(s.pendingVisas).toBe(1);
  });
});
