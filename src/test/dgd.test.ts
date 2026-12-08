import { describe, it, expect } from "vitest";
import { DGD, computeDGD } from "@/lib/dgd";
import { BENEFICIAIRES, buildPain001 } from "@/components/app/SepaVirements";

describe("DGD CHT-2026-01", () => {
  const r = computeDGD(DGD);
  it("total définitif 33 827,50 €", () => expect(r.total).toBe(33827.5));
  it("solde net 8 439,87 € HT / 9 283,86 € TTC", () => { expect(r.soldeHT).toBe(8439.87); expect(r.soldeTTC).toBe(9283.86); });
  it("RG à débloquer 1 860,52 € TTC", () => expect(r.rgTTC).toBe(1860.52));
});
describe("SEPA", () => {
  it("12 virements pour 3 006,50 €", () => {
    const x = buildPain001(BENEFICIAIRES);
    expect(x).toContain("<NbOfTxs>12</NbOfTxs>");
    expect(x).toContain("<CtrlSum>3006.50</CtrlSum>");
  });
});
