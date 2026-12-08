import { describe, expect, it } from "vitest";
import { revenueForPeriod } from "@/lib/revenue-period";
const rows = [
  { issue_date: "2026-11-05", total_ht: 1000, status: "Émise" }, { issue_date: "2026-10-10", total_ht: 500 }, { issue_date: "2026-08-01", total_ht: 300 },
  { issue_date: "2026-05-20", total_ht: 200 }, { issue_date: "2025-12-31", total_ht: 100 }, { issue_date: "2026-11-07", total_ht: 9999, status: "Annulée" }, { issue_date: null, total_ht: 77 },
];
describe("CA par période", () => {
  it("mois en cours : exclut annulées et brouillons sans date, compare au mois précédent", () => {
    const r = revenueForPeriod(rows, "1m", "2026-11");
    expect(r.total).toBe(1000); expect(r.previous).toBe(500); expect(r.deltaPct).toBe(1); expect(r.buckets).toHaveLength(1);
  });
  it("3 mois = mois en cours + 2 précédents", () => { const r = revenueForPeriod(rows, "3m", "2026-11"); expect(r.total).toBe(1500); expect(r.buckets.map(b => b.ym)).toEqual(["2026-09", "2026-10", "2026-11"]); expect(r.previous).toBe(300); });
  it("6 mois et 1 an", () => { expect(revenueForPeriod(rows, "6m", "2026-11").total).toBe(1800); expect(revenueForPeriod(rows, "12m", "2026-11").total).toBe(2100); expect(revenueForPeriod(rows, "12m", "2026-11").previous).toBe(0); });
  it("depuis le début : tout, sans comparaison", () => { const r = revenueForPeriod(rows, "all", "2026-11"); expect(r.total).toBe(2100); expect(r.previous).toBeNull(); expect(r.buckets[0]!.ym).toBe("2025-12"); });
  it("sans facture : zéro, pas de division par zéro", () => { const r = revenueForPeriod([], "all", "2026-11"); expect(r.total).toBe(0); expect(r.deltaPct).toBeNull(); expect(r.buckets).toHaveLength(1); });
  it("passage d'année", () => { expect(revenueForPeriod(rows, "3m", "2026-01").buckets.map(b => b.ym)).toEqual(["2025-11", "2025-12", "2026-01"]); });
});
