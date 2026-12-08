import { describe, expect, it } from "vitest";
import { mergeCategories, resolvePost, shares, totalsByPost } from "@/lib/account-analysis";

describe("analyse des relevés", () => {
  const lines = [
    { id: "a", kind: "achat" as const, label: "TOTAL", amountTtc: 80.5, bookedOn: "2026-01-02" },
    { id: "b", kind: "achat" as const, label: "AXA", amountTtc: 120, bookedOn: "2026-01-03" },
    { id: "c", kind: "recette" as const, label: "Client", amountTtc: 1000, bookedOn: "2026-01-04" },
  ];
  it("calcule les totaux par poste et corrige un poste incohérent", () => {
    const r = totalsByPost(lines, { a: "Carburant", b: "Encaissements clients", c: "Encaissements clients" });
    expect(r.expenseTotal).toBe(200.5);
    expect(r.incomeTotal).toBe(1000);
    expect(r.resolved["b"]).toBe("Autres dépenses");
    expect(r.categories.find((c) => c.name === "Carburant")?.total).toBe(80.5);
  });
  it("poste inconnu → poste par défaut, fusion et parts", () => {
    expect(resolvePost("n'importe quoi", "recette")).toBe("Autres recettes");
    const m = mergeCategories([[{ name: "Carburant", kind: "achat", total: 10, count: 1 }], [{ name: "Carburant", kind: "achat", total: 5.5, count: 2 }]]);
    expect(m[0]).toMatchObject({ total: 15.5, count: 3 });
    expect(shares([{ total: 1 }, { total: 3 }])).toEqual([25, 75]);
  });
});
