import { describe, expect, it } from "vitest";
import { parseReceived, vatRateOf } from "@/lib/einvoice-received";
describe("facture fournisseur reçue", () => {
  it("lit fournisseur, dates et lignes ; calcule HT, TVA et TTC depuis les lignes", () => {
    const r = parseReceived({ invoice: { id: 105337, number: "F-88", date: "2026-11-10T00:00:00Z", due_date: "2026-12-10", currency: "EUR", total: 120, contact: { name: "Point P", cin_value: "552 081 317 00011" }, invoice_lines: [{ description: "Sac de ciment", quantity: 10, unit: "sac", price: 10, taxes: [{ percent: 20 }] }] } })!;
    expect(r).toMatchObject({ providerId: "105337", number: "F-88", supplier: "Point P", supplierSiren: "552081317", issueDate: "2026-11-10", dueDate: "2026-12-10", totalHt: 100, vat: 20, totalTtc: 120, needsReview: null });
    expect(r.lines[0]).toMatchObject({ description: "Sac de ciment", quantity: 10, unitPriceHt: 10, vatPercent: 20 }); expect(vatRateOf(r)).toBe(20);
  });
  it("signale ce qui est incertain : total différent des lignes, détail absent, montant absent", () => {
    expect(parseReceived({ id: 1, total: 999, invoice_lines: [{ description: "x", quantity: 1, price: 100, taxes: [{ percent: 20 }] }] })!.needsReview).toContain("diffère");
    const flat = parseReceived({ id: 2, total: 107.1, currency: "EUR" })!; expect(flat).toMatchObject({ totalTtc: 107.1, vat: 0 }); expect(flat.needsReview).toContain("à vérifier");
    expect(parseReceived({ id: 3 })!.needsReview).toContain("Aucun montant");
    expect(parseReceived({ number: "sans id" })).toBeNull();
  });
  it("utilise les montants annoncés quand il n'y a pas de lignes", () => { expect(parseReceived({ id: 4, total_without_tax: 50, tax_amount: 10 })).toMatchObject({ totalHt: 50, vat: 10, totalTtc: 60, needsReview: null }); });
});
