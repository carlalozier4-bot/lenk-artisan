import { describe, expect, it } from "vitest";
import { checkFacturx } from "@/lib/facturx-checks";
import type { Company, BusinessRow } from "@/types/btp";
const company = { id: "a", name: "Entreprise", siret: "12345678901234", address: "Adresse" } as Company;
const client: BusinessRow = { id: "client", company_id: "a", name: "Client", address: "Adresse" };
const invoice: BusinessRow = { id: "invoice", company_id: "a", name: "Situation", number: "F-001", client_id: "client", issue_date: "2026-11-04", due_date: "2026-12-04", tax_mention: "TVA 20 %", total_ht: 100, tva_rate: 20, vat_amount: 20, total_ttc: 120, lines: [{ name: "Travaux" }] };
const state = (id: string, row = invoice, rows = [row]) => checkFacturx(company, row, client, rows).checks.find(c => c.id === id)?.state;
describe("Contrôles automatisés Factur-X", () => {
  it("refuse de contrôler une facture étrangère", () => expect(() => checkFacturx(company, { ...invoice, company_id: "b" }, client)).toThrow());
  it("rejette un client d’une autre entreprise", () => expect(checkFacturx(company, invoice, { ...client, company_id: "b" }).checks.find(c => c.id === "buyer")?.state).toBe("failed"));
  it("rejette un numéro dupliqué dans la même entreprise", () => expect(state("number", invoice, [invoice, { ...invoice, id: "duplicate" }])).toBe("failed"));
  it("ignore les numéros d’une autre entreprise", () => expect(state("number", invoice, [invoice, { ...invoice, id: "other", company_id: "b" }])).toBe("passed"));
  it("rejette un SIRET incomplet", () => expect(checkFacturx({ ...company, siret: "123" }, invoice, client).checks.find(c => c.id === "seller")?.state).toBe("failed"));
  it("rejette une date inexistante sans planter", () => expect(state("due-date", { ...invoice, due_date: "2026-99-99" })).toBe("failed"));
  it("rejette une échéance antérieure à l’émission", () => expect(state("due-date", { ...invoice, due_date: "2026-11-03" })).toBe("failed"));
  it("rejette un montant HT négatif", () => expect(state("ht", { ...invoice, total_ht: -1 })).toBe("failed"));
  it("rejette un taux supérieur à 100 %", () => expect(state("vat-rate", { ...invoice, tva_rate: 101 })).toBe("failed"));
  it("requiert une mention fiscale", () => expect(state("tax-mention", { ...invoice, tax_mention: " " })).toBe("failed"));
  it("requiert des lignes", () => expect(state("lines", { ...invoice, lines: [] })).toBe("failed"));
  it("accepte HT 100 + TVA 20 = TTC 120 avant retenue", () => expect(state("totals", { ...invoice, retention_rate: 5 })).toBe("passed"));
  it("accepte un arrondi de 2 centimes", () => expect(state("totals", { ...invoice, total_ttc: 120.02 })).toBe("passed"));
  it("rejette un écart de 3 centimes", () => expect(state("totals", { ...invoice, total_ttc: 120.03 })).toBe("failed"));
  it("ne présume pas les totaux manquants", () => expect(state("totals", { ...invoice, total_ttc: undefined })).toBe("pending"));
  it("ne certifie jamais PDF XML ou transmission à partir des seules données", () => {
    const report = checkFacturx(company, { ...invoice, transmission_status: "certified" }, client);
    expect(report.errors).toBe(0);
    for (const id of ["xml", "pdfa", "embedding", "delivery"]) expect(report.checks.find(c => c.id === id)?.state).toBe("pending");
  });
});