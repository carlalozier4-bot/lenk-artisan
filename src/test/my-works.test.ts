import { describe, expect, it } from "vitest";
import { baseKeyOf, isStale, itemValues, mergeCatalogue, revise, toOuvrage, workPayload, workValues } from "@/lib/my-works";
import { OUVRAGES } from "@/lib/ouvrages-catalog";
import type { BusinessRow } from "@/types/btp";

const row = (over: Partial<BusinessRow> = {}): BusinessRow => ({ id: "w1", company_id: "c1", name: "Pose carrelage", amount_ht: 50, category: "Carrelage", details: { unit: "m²", labourHours: 0.8, materialCost: 12, vatRate: 10, priceDate: "2026-01-10" }, created_at: "2026-01-01T00:00:00Z", ...over });

describe("mes ouvrages", () => {
  it("lit les détails d'une ligne", () => {
    expect(workValues(row())).toMatchObject({ unit: "m²", unitPrice: 50, labourHours: 0.8, materialCost: 12, vatRate: 10, corps: "Carrelage" });
  });
  it("accepte une ancienne ligne sans détails", () => {
    const v = workValues(row({ details: {} as never, category: "" }));
    expect(v).toMatchObject({ unit: "", labourHours: 0, materialCost: 0, vatRate: 20, corps: "Mes ouvrages", priceDate: "2026-01-01" });
  });
  it("prépare l'enregistrement avec des montants arrondis et positifs", () => {
    const p = workPayload({ name: " X ", corps: "", unit: "u", unitPrice: 10.456, labourHours: -1, materialCost: 3.333, vatRate: 20, priceDate: "2026-11-15" });
    expect(p).toMatchObject({ name: "X", category: "Mes ouvrages", amount: 10.46, details: { labourHours: 0, materialCost: 3.33, priceDate: "2026-11-15" } });
  });
  it("se présente au devis avec ses heures et ses matériaux", () => {
    expect(toOuvrage(row())).toMatchObject({ name: "Pose carrelage", unit: "m²", labourHours: 0.8, materialCost: 12, vatRate: 10, corps: "Mes ouvrages" });
  });
  it("révise les prix et date la révision", () => {
    const r = revise(workValues(row()), 10, 5, "2026-11-15");
    expect(r.materialCost).toBe(13.2); expect(r.unitPrice).toBe(52.5); expect(r.priceDate).toBe("2026-11-15");
    expect(revise(workValues(row()), -100, 0).materialCost).toBe(0);
  });
  it("repère les prix anciens", () => {
    expect(isStale("2026-01-10", new Date("2026-11-15"))).toBe(true);
    expect(isStale("2026-10-01", new Date("2026-11-15"))).toBe(false);
    expect(isStale("", new Date("2026-11-15"))).toBe(false);
  });

  it("applique mes prix aux ouvrages du catalogue et ajoute les miens", () => {
    const std = OUVRAGES[0]!;
    const override = row({ id: "o1", name: std.name, category: std.corps, amount_ht: 999, details: { unit: std.unit, labourHours: 2, materialCost: 7, vatRate: 20, priceDate: "2026-11-01", baseKey: baseKeyOf(std) } });
    const own = row({ id: "p1", name: "Mon ouvrage", details: { unit: "u", labourHours: 1, materialCost: 2, vatRate: 10, priceDate: "2026-11-02" } });
    const list = mergeCatalogue(OUVRAGES, [override, own]);
    expect(list).toHaveLength(OUVRAGES.length + 1);
    expect(list[0]).toMatchObject({ origin: "perso", name: "Mon ouvrage", rowId: "p1" });
    expect(list[1]).toMatchObject({ origin: "modifie", unitPrice: 999, rowId: "o1", priceDate: "2026-11-01" });
    expect(list[2]!.origin).toBe("standard");
        expect(itemValues(list[1]!).baseKey).toBe(baseKeyOf(std));
    expect(workPayload(itemValues(list[1]!)).details).toMatchObject({ baseKey: baseKeyOf(std) });
  });
});
