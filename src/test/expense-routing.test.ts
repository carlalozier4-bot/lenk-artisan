import { describe, expect, it } from "vitest";
import { extractedExpenseSchema, stockableLines, validateExpenseTotals } from "@/lib/expense-validation";

const base = { supplier: "Point P", date: "2026-11-10", ht: 100, vat: 20, ttc: 120, category: "Matériaux", projectId: null };
describe("lecture IA : orientation des justificatifs", () => {
  it("un ancien format sans classement reste une simple dépense", () => {
    const e = extractedExpenseSchema.parse(base);
    expect(e.kind).toBe("autre");
    expect(e.lines).toEqual([]);
    expect(e.operatingCategory).toBe("Autre");
  });
  it("refuse une destination ou un corps de métier inconnus", () => {
    expect(() => extractedExpenseSchema.parse({ ...base, kind: "cadeau" })).toThrow();
    expect(() => extractedExpenseSchema.parse({ ...base, kind: "materiel", lines: [{ designation: "Sac de ciment", quantity: 10, unit: "sac", unitPriceHt: 9, trade: "Peinture" }] })).toThrow();
  });
  it("seules les lignes avec une quantité positive entrent en stock", () => {
    const e = extractedExpenseSchema.parse({ ...base, kind: "materiel", lines: [
      { designation: "Sac de ciment 35 kg", quantity: 20, unit: "sac", unitPriceHt: 8.5, trade: "Gros œuvre" },
      { designation: "Câble U1000 R2V 3G2,5", quantity: 100, unit: "m", unitPriceHt: 1.2, trade: "Électricité" },
      { designation: "Livraison", quantity: 0, unit: "", unitPriceHt: 45, trade: "Autre" },
    ] });
    expect(stockableLines(e.lines).map((l) => l.trade)).toEqual(["Gros œuvre", "Électricité"]);
  });
  it("accepte tous les corps de métier du bâtiment, dont la quincaillerie", () => {
    const trades = ["Gros œuvre", "Charpente & couverture", "Menuiserie", "Quincaillerie", "Plâtrerie & cloisons", "Étanchéité & façade", "VRD & terrassement", "Thermique", "Électricité", "Plomberie", "Finitions", "Outillage & EPI", "Autre"];
    for (const trade of trades) expect(() => extractedExpenseSchema.parse({ ...base, kind: "materiel", lines: [{ designation: "Article", quantity: 1, unit: "pièce", unitPriceHt: 1, trade }] })).not.toThrow();
  });
  it("contrôle toujours HT + TVA = TTC", () => {
    expect(() => validateExpenseTotals(100, 20, 130)).toThrow();
    expect(() => validateExpenseTotals(100, 20, 120)).not.toThrow();
  });
});
