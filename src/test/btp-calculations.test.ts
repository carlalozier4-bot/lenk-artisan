import { describe, expect, it } from "vitest";
import { calculateRealTimeProfitability, calculateSituationBilling } from "@/utils/btpCalculations";
import { dataMode } from "@/data/btpMockData";
describe("Situations BTP", () => {
  it("retient 5% du TTC sans réduire la base TVA", () => {
    const r = calculateSituationBilling([{ name: "Lot", quantity: 10, unitPrice: 100, progress: 100, previousProgress: 0, vatRate: 20 }]);
    expect(r.monthHT).toBe(1000); expect(r.totalVAT).toBe(200); expect(r.retentionTTC).toBe(60); expect(r.payableTTC).toBe(1140);
  });
  it("ventile 20%, 10%, 5,5% et autoliquidation 0%", () => {
    const r = calculateSituationBilling([20,10,5.5,0].map(vatRate => ({ name:"Lot",quantity:1,unitPrice:100,progress:100,previousProgress:0,vatRate })),0);
    expect(r.totalVAT).toBe(35.5); expect(r.payableTTC).toBe(435.5);
  });
  it("ne facture que l'avancement nouveau", () => {
    expect(calculateSituationBilling([{name:"Lot",quantity:1,unitPrice:1000,progress:60,previousProgress:30,vatRate:10}],0).monthHT).toBe(300);
  });
  it("compare les quatre composantes du déboursé", () => {
    const r = calculateRealTimeProfitability(1000,500,{materials:200,labour:150,subcontracting:100,equipment:50}); expect(r.margin).toBe(500); expect(r.marginPct).toBe(50); expect(r.variance).toBe(0);
  });
  it("ne transforme pas un compte réel en démonstration", () => { expect(dataMode(false)).toBe("real"); expect(dataMode(true)).toBe("demo"); });
});