import { describe, expect, it } from "vitest";
import { parisMonthStartIso, vipOverage } from "@/lib/vip-quota";
describe("quota de chantiers VIP", () => {
  it("rien à payer dans le quota", () => { expect(vipOverage({ activated: 5, included: 5, extraPriceCents: 200 })).toEqual({ extra: 0, extraCents: 0 }); });
  it("supplément par chantier au-delà du quota", () => { expect(vipOverage({ activated: 8, included: 5, extraPriceCents: 200 })).toEqual({ extra: 3, extraCents: 600 }); });
  it("début de mois à Paris", () => { expect(parisMonthStartIso(new Date("2026-11-16T12:00:00Z")).startsWith("2026-10-31T23:00") || parisMonthStartIso(new Date("2026-11-16T12:00:00Z")).startsWith("2026-11-01")).toBe(true); });
});
