/**
 * Scénario de bout en bout (mêmes données que la démo chargée dans « test lenkos », octobre 2026) :
 * pointage + congé + arrêt maladie -> bulletins -> écritures de paie -> FEC équilibré avec amortissement et emprunt.
 */
import { describe, expect, it } from "vitest";
import { checkFec, numberEntries, type Entry } from "@/lib/accounting";
import { assetEntries, loanEntries } from "@/lib/accounting-close";
import { computePayslip, DEFAULT_SETTINGS, payslipEntries, type PayInput } from "@/lib/payroll";
/** Ces scénarios testent le moteur de paie en mode BTP (toujours disponible) ; LENK OS Immo est réglé par défaut sur la convention de l'immobilier. */
const BTP_SETTINGS = { btp: true, caisseConges: true, caisseCongesRate: 20.7, intemperiesRate: 0.68, prevoyanceAuto: true, convention: "Bâtiment ouvriers (< 10 salariés) - IDCC 1596" };

const ts = (from: string, to: string, hours: (d: string) => number, skip: [string, string] | null) => {
  const out: { date: string; hours: number; days: number }[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86400000) { const d = new Date(t), w = d.getUTCDay(), s = d.toISOString().slice(0, 10); if (w === 0 || w === 6 || (skip && s >= skip[0] && s <= skip[1])) continue; out.push({ date: s, hours: hours(s), days: 0 }); }
  return out;
};
const settings = { ...DEFAULT_SETTINGS, ...BTP_SETTINGS, mensualisation: false, ape: "4120A", urssaf: "DEMO", atRate: 4.2 };
const common = { period: "2026-10", employer: { name: "test lenkos", siret: "98539820500015", address: "12 rue des Artisans, 69000 Lyon" }, settings, allowances: [], cumul: { gross: 0, netTaxable: 0, hsExempt: 0, cpAcquired: 0, cpTaken: 0 } };
const michel: PayInput = { ...common, employee: { id: "m", name: "Test MICHEL", payMode: "hourly", payRate: 20, category: "ouvrier", emploi: "Maçon qualifié", coefficient: "N3P2", hireDate: "2024-03-01", pasRate: 7.5, ssn: "1 85 05 75 123 456 78" }, timesheets: ts("2026-10-01", "2026-10-30", (d) => (d >= "2026-10-26" ? 9 : 8), ["2026-10-19", "2026-10-23"]), absences: [{ kind: "conge_paye", start: "2026-10-19", end: "2026-10-23", days: 5, maintienPct: 0 }] };
const julie: PayInput = { ...common, employee: { id: "j", name: "Julie DUPONT", payMode: "hourly", payRate: 14.5, category: "etam", emploi: "Secrétaire - assistante", coefficient: "220", hireDate: "2025-01-15", pasRate: 0, ssn: "2 92 11 69 123 456 12" }, timesheets: ts("2026-10-01", "2026-10-30", () => 7, ["2026-10-19", "2026-10-21"]), absences: [{ kind: "maladie", start: "2026-10-19", end: "2026-10-21", days: 3, maintienPct: 0 }] };

describe("scénario paie -> comptabilité", () => {
  const a = computePayslip(michel), b = computePayslip(julie);
  it("calcule les heures et les absences attendues", () => {
    expect(a.overtime25).toBe(18); expect(a.overtime50).toBe(2); // 5 h + 5 h + 8 h à 25 % ; semaine du 26/10 : 45 h, dont 2 h à 50 %
    expect(a.informative.some((t) => /caisse de congés/.test(t))).toBe(true); expect(a.conges.taken).toBe(5);
    expect(b.informative.some((t) => /CPAM/.test(t))).toBe(true); expect(b.hoursWorked).toBe(7 * 19);
    for (const s of [a, b]) { expect(s.netToPay).toBeGreaterThan(0); expect(s.netToPay).toBeLessThan(s.gross + s.exemptTotal); expect(s.warnings.filter((w) => /APE|AT|sécurité sociale/.test(w))).toHaveLength(0); }
  });
  it("produit un FEC de paie équilibré, avec emprunt et amortissement, sans erreur hors validation d'exercice", () => {
    const entries: Entry[] = [
      ...payslipEntries([a, b], 2026),
      ...assetEntries([{ id: "a1", label: "Mini-pelle", acquiredOn: "2026-03-15", costHt: 24000, durationYears: 5, account: "215400" }], 2026),
      ...loanEntries({ id: "loan123456", label: "Banque démo", principal: 20000, annualRate: 4, startDate: "2026-06-01", months: 24 }, 2026).entries,
    ];
    const rows = numberEntries(entries, 2026), report = checkFec(rows, 2026);
    expect(report.errors.filter((e) => !/validation des écritures/.test(e))).toEqual([]);
    const pay = rows.filter((r) => r.journalCode === "PA"), sum = (acc: string, k: "debit" | "credit") => pay.filter((r) => r.compteNum === acc).reduce((t, r) => t + r[k], 0);
    expect(sum("421000", "credit")).toBeCloseTo(a.netToPay + b.netToPay, 2);
    expect(sum("641100", "debit")).toBeCloseTo(a.gross + b.gross + a.exemptTotal + b.exemptTotal, 2);
    expect(sum("442100", "credit")).toBeCloseTo(a.pas + b.pas, 2);
    expect(rows.some((r) => r.compteNum === "681120")).toBe(true); expect(rows.some((r) => r.compteNum === "661000")).toBe(true);
  });
});
