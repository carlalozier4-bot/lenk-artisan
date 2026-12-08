import { describe, expect, it } from "vitest";
import { applyPurchase, readPurchases } from "@/lib/stock-purchases";
const p = { id: "r1:0", date: "2026-11-16", supplier: "Aubade", invoiceNumber: "F-77", designation: "Carrelage 60x60", quantity: 45, unit: "m²", unitPriceHt: 22.5, expenseId: "e1", documentPath: "c/f.pdf", fileName: "f.pdf", source: "ia" as const };
describe("achats sur la fiche article", () => {
  it("ajoute l'achat, calcule le total HT et met à jour dernier prix, fournisseur, unité, référence", () => {
    const d = applyPurchase({ alertThreshold: 10, reference: "" }, { ...p, reference: "AUB-6060" });
    expect(d["alertThreshold"]).toBe(10); expect(d["lastSupplier"]).toBe("Aubade"); expect(d["lastUnitPriceHt"]).toBe(22.5); expect(d["unit"]).toBe("m²"); expect(d["reference"]).toBe("AUB-6060");
    expect(readPurchases(d)).toEqual([{ ...p, totalHt: 1012.5 }]);
  });
  it("relire la même ligne ne duplique pas ; une référence saisie à la main n'est pas écrasée", () => {
    const d1 = applyPurchase({ reference: "MA-REF" }, { ...p, reference: "AUB" }), d2 = applyPurchase(d1, { ...p, expenseId: "e2", reference: "AUB" });
    expect(readPurchases(d2)).toHaveLength(1); expect(readPurchases(d2)[0]!.expenseId).toBe("e2"); expect(d2["reference"]).toBe("MA-REF");
  });
  it("un prix à 0 n'écrase pas le dernier prix connu ; détails absents ou invalides tolérés", () => {
    expect(applyPurchase({ lastUnitPriceHt: 5 }, { ...p, unitPriceHt: 0, id: "r2:0" })["lastUnitPriceHt"]).toBe(5);
    expect(readPurchases(null)).toEqual([]); expect(readPurchases({ purchases: "x" })).toEqual([]);
  });
});
