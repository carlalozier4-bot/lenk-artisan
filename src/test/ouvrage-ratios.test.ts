import { describe, expect, it } from "vitest";
import { ouvrageNote, ouvrageRatios } from "@/lib/ouvrage-ratios";
import { OUVRAGES } from "@/lib/ouvrages-catalog";

describe("ratios d'un ouvrage", () => {
  it("calcule matériaux, main-d'œuvre et marge", () => {
    const r = ouvrageRatios({ unitPrice: 100, labourHours: 1, materialCost: 20 }, 30);
    expect(r.materials).toBeCloseTo(0.2); expect(r.labour).toBeCloseTo(0.3); expect(r.margin).toBeCloseTo(0.5);
    expect(r.materialsTone).toBe("good"); expect(r.marginTone).toBe("good");
  });
  it("signale les seuils", () => {
    expect(ouvrageRatios({ unitPrice: 100, labourHours: 0, materialCost: 30 }, 30).materialsTone).toBe("watch");
    expect(ouvrageRatios({ unitPrice: 100, labourHours: 0, materialCost: 40 }, 30).materialsTone).toBe("bad");
    expect(ouvrageRatios({ unitPrice: 100, labourHours: 2, materialCost: 20 }, 30).marginTone).toBe("watch");
    expect(ouvrageRatios({ unitPrice: 100, labourHours: 3, materialCost: 20 }, 30).marginTone).toBe("bad");
  });
  it("ne divise pas par zéro et ignore un coût horaire négatif", () => {
    expect(ouvrageRatios({ unitPrice: 0, labourHours: 1, materialCost: 5 }, 30).margin).toBeNull();
    expect(ouvrageRatios({ unitPrice: 100, labourHours: 1, materialCost: 0 }, -10).labour).toBe(0);
  });
  it("sait calculer tout le catalogue", () => {
    for (const o of OUVRAGES) expect(Number.isFinite(ouvrageRatios(o, 35).margin ?? 0)).toBe(true);
    expect(ouvrageNote(OUVRAGES[0]!)).toContain("TVA");
  });
});
