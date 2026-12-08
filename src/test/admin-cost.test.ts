import { describe, expect, it } from "vitest";
import { estimateCostEur } from "@/lib/admin-cost";

describe("estimateCostEur", () => {
  it("vaut 0 sans consommation", () => expect(estimateCostEur(0, 0)).toBe(0));
  it("additionne entrée et sortie", () => expect(estimateCostEur(1_000_000, 1_000_000)).toBe(16.8));
  it("arrondit au centime", () => expect(estimateCostEur(1500, 500)).toBe(0.01));
});
