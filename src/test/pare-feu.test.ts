import { describe, it, expect } from "vitest";
import { computePareFeu } from "@/components/app/PareFeuFiscal";

describe("Pare-feu fiscal", () => {
  it("ACRE + régime réel: sanctuarisé 16 428,50 €, reste 32 662,69 €", () => {
    const r = computePareFeu({ acre: true, franchise: false });
    expect(r.sanctuaire).toBeCloseTo(16428.5, 2);
    expect(r.reste).toBeCloseTo(32662.69, 2);
  });
  it("sans ACRE, le taux global passe à 23,7 %", () => {
    expect(computePareFeu({ acre: false, franchise: false }).globalRate).toBeCloseTo(0.237, 4);
  });
  it("franchise TVA libère la provision TVA", () => {
    expect(computePareFeu({ acre: true, franchise: true }).reste).toBeCloseTo(32662.69 + 2270.74, 2);
  });
});
