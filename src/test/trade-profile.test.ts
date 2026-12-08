import { describe, expect, it } from "vitest";
import { achievedMargin, budgetTotal, regimeKind, suggestedSellRate, tradeErrors, tradeWarnings, visibleFields, type TradeProfile } from "@/lib/trade-profile";

const base: TradeProfile = {
  tradeKey: "plomberie", name: "Plomberie", code: "", description: "", notes: "", pricingUnit: "heure", sellRateHt: 0, costRateHt: 0, overheadPct: 0, targetMarginPct: 0,
  budgetHt: 0, budgetMaterialsHt: 0, budgetLabourHt: 0, budgetSubcontractHt: 0, budgetHours: 0, revenueTargetHt: 0, vatRate: null, reverseCharge: false,
  subcontractSharePct: 0, suppliesSharePct: 0, microCategory: "", decennaleCovered: "oui", qualification: "", revenueAccount: "", leadEmployeeId: null,
};
describe("fiche corps d'état", () => {
  it("détecte le statut", () => {
    expect(regimeKind("micro_bic")).toBe("micro"); expect(regimeKind("ei_reel")).toBe("ei"); expect(regimeKind("societe_is")).toBe("societe");
  });
  it("calcule le prix conseillé et la marge atteinte", () => {
    expect(suggestedSellRate(40, 20, 30)).toBe(68.57); // 40 × 1,2 ÷ 0,7
    expect(suggestedSellRate(0, 20, 30)).toBeNull(); expect(suggestedSellRate(40, 20, 100)).toBeNull();
    expect(achievedMargin(60, 40, 20)).toBe(20); // (60 − 48) ÷ 60
    expect(achievedMargin(40, 40, 20)!).toBeLessThan(0);
  });
  it("le détail du budget remplace le total saisi", () => {
    expect(budgetTotal({ ...base, budgetHt: 1000 })).toBe(1000);
    expect(budgetTotal({ ...base, budgetHt: 1000, budgetMaterialsHt: 300, budgetLabourHt: 500.5 })).toBe(800.5);
  });
  it("adapte les champs au statut", () => {
    expect(visibleFields("micro", false)).toMatchObject({ microCategory: true, overhead: false, revenueAccount: false, vat: true });
    expect(visibleFields("societe", false)).toMatchObject({ microCategory: false, overhead: true, revenueAccount: true });
    expect(visibleFields("societe", true)).toMatchObject({ vat: false, reverseCharge: false });
  });
  it("contrôles bloquants", () => {
    expect(tradeErrors("micro", false, base)[0]).toMatch(/services ou de ventes/);
    expect(tradeErrors("micro", false, { ...base, microCategory: "services" })).toEqual([]);
    expect(tradeErrors("societe", true, { ...base, vatRate: 10 })[0]).toMatch(/franchise/);
    expect(tradeErrors("societe", false, { ...base, reverseCharge: true, vatRate: 20 })[0]).toMatch(/autoliquidation/i);
    expect(tradeErrors("societe", false, { ...base, revenueAccount: "606000" })[0]).toMatch(/classe 7/);
    expect(tradeErrors("societe", false, { ...base, name: " " })[0]).toMatch(/nom/);
  });
  it("avertit sans bloquer", () => {
    expect(tradeWarnings("societe", { ...base, decennaleCovered: "non" }).join(" ")).toMatch(/décennale/);
    expect(tradeWarnings("societe", { ...base, sellRateHt: 30, costRateHt: 40 }).join(" ")).toMatch(/à perte/);
    expect(tradeWarnings("societe", { ...base, sellRateHt: 50, costRateHt: 40, overheadPct: 20, targetMarginPct: 30 }).join(" ")).toMatch(/en dessous/);
    expect(tradeWarnings("micro", { ...base, sellRateHt: 50, costRateHt: 40, overheadPct: 50 }).join(" ")).not.toMatch(/perte/); // micro : pas de frais généraux
  });
});
