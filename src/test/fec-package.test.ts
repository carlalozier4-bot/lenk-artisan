import { describe, expect, it } from "vitest";
import { bankEntry, checkFec, invoiceEntry, numberEntries, trialBalance, buildFec } from "@/lib/accounting";
import { buildFecPackage } from "@/lib/fec-package";
import { crc32 } from "@/lib/zip";

/** Relit une archive ZIP "stored" (annuaire central) : nom → contenu. */
function unzip(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = new Map<string, Uint8Array>();
  let eocd = b.length - 22; expect(v.getUint32(eocd, true)).toBe(0x06054b50);
  const n = v.getUint16(eocd + 10, true); let p = v.getUint32(eocd + 16, true);
  for (let i = 0; i < n; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const crc = v.getUint32(p + 16, true), size = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), off = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.slice(p + 46, p + 46 + nl)), ln = v.getUint16(off + 26, true), le = v.getUint16(off + 28, true), s = off + 30 + ln + le;
    const data = b.slice(s, s + size); expect(crc32(data)).toBe(crc); out.set(name, data); p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}
const inv = { id: "i1", number: "F-1", issueDate: "2026-10-02", client: "=Duval; \"Bât\"", kind: "Situation", totalHt: 1000, vat: 200, creditFor: null };
describe("dossier FEC pour l'expert-comptable", () => {
  const rows = numberEntries([invoiceEntry(inv), bankEntry({ id: "t1", bookedOn: "2026-10-20", label: "VIR", amount: 1200, matches: [{ invoiceId: "i1", expenseId: null, amount: 1200 }], post: null }, new Map([["i1", { client: "Duval" }]]), new Map())], 2026).map((r) => ({ ...r, validDate: "2026-12-31" }));
  const pkg = buildFecPackage({ rows, balance: trialBalance(rows), report: checkFec(rows, 2026), siren: "123 456 789", company: "Test SAS", year: 2026 });
  const files = unzip(pkg.zip), txt = (n: string) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(files.get(n));
  it("contient le FEC .txt réglementaire, le CSV, l'Excel, la balance et la notice", () => {
    expect([...files.keys()].sort()).toEqual(["123456789FEC20261231.txt", "FEC_2026.csv", "FEC_2026.xlsx", "LISEZMOI.txt", "balance_generale_2026.csv"].sort());
    expect(txt("123456789FEC20261231.txt")).toBe(buildFec(rows, { siren: "123456789", year: 2026 }).text);
  });
  it("CSV : point-virgule, BOM, virgule décimale, même nombre de lignes, formules neutralisées", () => {
    const c = txt("FEC_2026.csv"); expect(c.charCodeAt(0)).toBe(0xfeff);
    const lines = c.split("\r\n").filter(Boolean); expect(lines.length).toBe(txt("123456789FEC20261231.txt").split("\r\n").filter(Boolean).length);
    expect(lines[0]!.split(";")).toHaveLength(18); expect(c).toContain("1200,00"); expect(c).toContain("\"'=Duval; \"\"Bât\"\"\"");
  });
  it("Excel : archive valide avec 3 feuilles, montants numériques", () => {
    const x = unzip(files.get("FEC_2026.xlsx")!);
    expect([...x.keys()]).toEqual(expect.arrayContaining(["[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml", "xl/worksheets/sheet3.xml"]));
    const s1 = new TextDecoder().decode(x.get("xl/worksheets/sheet1.xml")); expect(s1).toContain("<v>1200</v>"); expect(s1).toContain("JournalCode");
  });
  it("notice : équilibre débit/crédit annoncé", () => { expect(txt("LISEZMOI.txt")).toContain("(équilibré)"); });
});
