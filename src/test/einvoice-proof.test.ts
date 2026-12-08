import { describe, expect, it } from "vitest";
import { buildTransmissionProof } from "@/lib/einvoice-proof";

describe("attestation de transmission", () => {
  it("produit un PDF, avec la mention d'essai en bac à sable", async () => {
    const base = { companyName: "ACME", siret: "12345678901234", invoiceNumber: "FAC-2026-000003", clientName: "Martin", totalTtc: 600, platformRef: "840891", sentAt: "2026-11-18T13:23:09Z", state: "issued", checkedAt: null };
    const a = await buildTransmissionProof({ ...base, sandbox: true }), b = await buildTransmissionProof({ ...base, sandbox: false });
    expect(new TextDecoder().decode(a.slice(0, 5))).toBe("%PDF-");
    expect(a.length).toBeGreaterThan(b.length); // la ligne « essai » n'existe qu'en bac à sable
  });
});
