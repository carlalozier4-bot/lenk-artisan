import { describe, expect, it } from "vitest";
import { buildZip, crc32 } from "@/lib/zip";
import { computeModel, continuity, buildCsvFiles, type PackInput, type PackStatement } from "@/lib/accountant-pack";

const st = (o: Partial<PackStatement>): PackStatement => ({ id: "s", fileName: "f.pdf", bank: "B", periodStart: "2026-09-01", periodEnd: "2026-09-30", opening: 0, closing: 0, diff: 0, lines: 1, skipped: 0, duplicates: 0, pageCount: 1, status: "controle_ok", createdAt: "2026-11-01T00:00:00Z", confirmedAt: null, ...o });

describe("zip", () => {
  it("CRC-32 de référence et structure de l'archive", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    const z = buildZip([{ name: "é.txt", data: new TextEncoder().encode("abc") }]);
    expect(new DataView(z.buffer).getUint32(0, true)).toBe(0x04034b50);
    expect(new DataView(z.buffer).getUint32(z.length - 22, true)).toBe(0x06054b50);
  });
});

describe("dossier expert-comptable", () => {
  it("détecte une rupture de continuité entre deux relevés", () => {
    const g = continuity([st({ fileName: "sept", periodStart: "2026-09-01", opening: 100, closing: 200 }), st({ fileName: "oct", periodStart: "2026-10-01", opening: 250, closing: 300 })]);
    expect(g).toEqual([{ from: "sept", to: "oct", diff: 50 }]);
    expect(continuity([st({ periodStart: "2026-09-01", opening: 1, closing: 2 }), st({ periodStart: "2026-10-01", opening: 2, closing: 3 })])).toEqual([]);
  });
  it("signale relevé incomplet, mouvements non rapprochés et produit les 7 tableaux", () => {
    const input: PackInput = {
      year: 2026, generatedAt: "2026-11-15T10:00:00Z", company: { name: "X", siret: "1", address: "", legalForm: "", rcs: "", tvaNumber: "", tvaRegime: "reel", taxRegime: "societe_is", bankName: "" },
      entries: [], statements: [st({ status: "en_lecture", lines: 48 })], integrity: { ok: true, brokenSeq: null, count: 0, lastHash: "" }, invoices: [], expenses: [],
      bank: { accounts: [{ id: "a", name: "C", opening_date: "2026-08-31", opening_balance: 10 }], transactions: [{ id: "t", account_id: "a", booked_on: "2026-09-02", label: "L", amount_ttc: -5, external_key: "releve:k" }], matches: [] }, analyses: [],
    };
    const m = computeModel(input);
    expect(m.checks.find((c) => c.label.startsWith("Tous les relevés"))?.ok).toBe(false);
    expect(m.checks.find((c) => c.label.startsWith("Mouvements bancaires"))?.ok).toBe(false);
    expect(m.checks.find((c) => c.label.startsWith("Journal bancaire"))?.ok).toBe(false);
    expect(buildCsvFiles(input)).toHaveLength(7);
  });
});
