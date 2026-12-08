import { describe, expect, it } from "vitest";
import { absenceDaysIn, computePayslip, DEFAULT_SETTINGS, mergeRateSets, payslipEntries, RATE_DEFAULTS, ratesFor, type PayInput } from "@/lib/payroll";
import { isBalanced } from "@/lib/accounting";
/** Ces scénarios testent le moteur de paie en mode BTP (toujours disponible) ; LENK OS Immo est réglé par défaut sur la convention de l'immobilier. */
const BTP_SETTINGS = { btp: true, caisseConges: true, caisseCongesRate: 20.7, intemperiesRate: 0.68, prevoyanceAuto: true, convention: "Bâtiment ouvriers (< 10 salariés) - IDCC 1596" };

const base = (over: Partial<PayInput> = {}): PayInput => ({
  period: "2026-10", employer: { name: "Test SARL", siret: "12345678900011", address: "1 rue du Test" },
  employee: { id: "e1", name: "Paul Maçon", payMode: "hourly", payRate: 15, category: "ouvrier", emploi: "Maçon", coefficient: "210", hireDate: "2024-01-01", pasRate: 5, ssn: "1 85 05 75 123 456 78" },
  settings: { ...DEFAULT_SETTINGS, ...BTP_SETTINGS, mensualisation: false, ape: "4399C", atRate: 4, urssaf: "117000001" },
  timesheets: [], absences: [], allowances: [], cumul: { gross: 0, netTaxable: 0, hsExempt: 0, cpAcquired: 0, cpTaken: 0 }, ...over,
});
// Octobre 2026 : lundis 5, 12, 19, 26. 4 semaines à 40 h (8 h x 5 j).
const days = (mondays: string[], h = 8) => mondays.flatMap((m) => [0, 1, 2, 3, 4].map((i) => ({ date: new Date(Date.parse(m) + i * 86400000).toISOString().slice(0, 10), hours: h, days: 0 })));

describe("moteur de paie", () => {
  it("calcule heures normales et heures supplémentaires par semaine civile", () => {
    const s = computePayslip(base({ timesheets: days(["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"]) }));
    expect(s.hoursWorked).toBe(160); expect(s.overtime25).toBe(20); expect(s.overtime50).toBe(0);
    expect(s.earnings[0]!.amount).toBe(2100); expect(s.earnings[1]!.amount).toBe(375); expect(s.gross).toBe(2475);
  });
  it("garde les égalités du bulletin : net, coût employeur, cumuls", () => {
    const s = computePayslip(base({ timesheets: days(["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"]), allowances: [{ date: "2026-10-06", meal: 10, transport: 0, travel: 5 }] }));
    expect(s.netBeforeTax).toBeCloseTo(s.gross - s.totalSal, 2);
    expect(s.netToPay).toBeCloseTo(s.netBeforeTax + s.exemptTotal - s.pas, 2);
    expect(s.exemptTotal).toBe(15); expect(s.employerCost).toBeCloseTo(s.gross + s.exemptTotal + s.totalEmp, 2);
    expect(s.pas).toBeCloseTo(s.netTaxable * 0.05, 2); expect(s.cumul.gross).toBe(s.gross);
    expect(s.contributions.some((c) => c.code === "CSG-D")).toBe(true); expect(s.netToPay).toBeLessThan(s.gross);
  });
  it("applique la RGDU : maximum au SMIC (0,3981), dégressive, nulle à 3 SMIC", () => {
    const m = ["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"];
    const at = computePayslip(base({ employee: { ...base().employee, payRate: 12.31 }, timesheets: days(m, 7) }));
    const l = at.contributions.find((c) => c.code === "RGDU")!; expect(l.rateEmp).toBeCloseTo(-39.81, 2); expect(l.amountEmp).toBeCloseTo(-0.3981 * at.gross, 1);
    const mid = computePayslip(base({ employee: { ...base().employee, payRate: 20 }, timesheets: days(m, 7) })).contributions.find((c) => c.code === "RGDU")!;
    expect(mid.rateEmp).toBeLessThan(0); expect(mid.rateEmp).toBeGreaterThan(-39.81);
    expect(computePayslip(base({ employee: { ...base().employee, payRate: 40 }, timesheets: days(m, 7) })).contributions.find((c) => c.code === "RGDU")).toBeUndefined();
  });
  it("utilise les taux du mois : SMIC 12,02 avant juin 2026, 12,31 ensuite ; retraite ETAM distincte ; chômage 4 %", () => {
    expect(ratesFor("2026-05").set.r.smicHourly).toBe(12.02); expect(ratesFor("2026-06").set.r.smicHourly).toBe(12.31);
    const etam = computePayslip(base({ employee: { ...base().employee, category: "etam" }, timesheets: days(["2026-10-05"], 8) }));
    expect(etam.contributions.find((c) => c.code === "RET-T1")!.rateSal).toBe(3.4); expect(etam.contributions.find((c) => c.code === "CHO")!.rateEmp).toBe(4);
    const ouv = computePayslip(base({ timesheets: days(["2026-10-05"], 8) }));
    expect(ouv.contributions.find((c) => c.code === "RET-T1")!.rateSal).toBe(3.15); expect(ouv.contributions.some((c) => c.code === "PREV")).toBe(true);
  });
  it("signale des taux périmés dès janvier 2027 tant que le jeu 2027 n'est pas chargé", () => {
    const s = computePayslip(base({ period: "2027-01", timesheets: days(["2027-01-04"], 8) }));
    expect(s.stale).toBe(true); expect(s.warnings.join(" ")).toMatch(/taux de 2027 sont en cours de mise à jour/);
    expect(computePayslip(base({ timesheets: days(["2026-10-05"], 8) })).stale).toBe(false);
  });
  it("traite congés (caisse BTP), maladie, sans solde et férié", () => {
    const ts = days(["2026-10-05", "2026-10-12"]);
    const s = computePayslip(base({ timesheets: ts, absences: [{ kind: "conge_paye", start: "2026-10-19", end: "2026-10-23", days: 5, maintienPct: 0 }, { kind: "maladie", start: "2026-10-26", end: "2026-10-30", days: 5, maintienPct: 0 }, { kind: "ferie_chome", start: "2026-10-01", end: "2026-10-01", days: 1, maintienPct: 0 }] }));
    expect(s.informative.filter((t) => /caisse de congés/.test(t))).toHaveLength(1); expect(s.informative.some((t) => /CPAM/.test(t))).toBe(true);
    expect(s.earnings.some((l) => l.label === "Jour férié chômé" && l.amount === 105)).toBe(true);
    expect(s.conges.taken).toBe(5);
  });
  it("répartit une absence à cheval sur deux mois au prorata des jours ouvrés", () => {
    const a = { start: "2026-10-29", end: "2026-11-03", days: 4 }; // jeu, ven | lun, mar
    expect(absenceDaysIn(a, "2026-10")).toBe(2); expect(absenceDaysIn(a, "2026-11")).toBe(2); expect(absenceDaysIn(a, "2026-12")).toBe(0);
  });
  it("maintien de salaire maladie partiel", () => {
    const s = computePayslip(base({ absences: [{ kind: "maladie", start: "2026-10-05", end: "2026-10-09", days: 5, maintienPct: 90 }] }));
    expect(s.gross).toBeCloseTo(5 * 7 * 15 * 0.9, 2);
  });
  it("signale les données manquantes", () => {
    const s = computePayslip(base({ settings: { ...DEFAULT_SETTINGS, ...BTP_SETTINGS, mensualisation: false }, employee: { ...base().employee, ssn: "", pasRate: 0 }, timesheets: days(["2026-10-05"]) }));
    expect(s.warnings.join(" ")).toMatch(/AT/); expect(s.warnings.join(" ")).toMatch(/APE/); expect(s.warnings.join(" ")).toMatch(/sécurité sociale/); expect(s.warnings.join(" ")).toMatch(/prélèvement/);
  });
  it("mode journalier : pas d'heures supplémentaires", () => {
    const s = computePayslip(base({ employee: { ...base().employee, payMode: "daily", payRate: 120 }, timesheets: [{ date: "2026-10-05", hours: 0, days: 1 }, { date: "2026-10-06", hours: 0, days: 1 }] }));
    expect(s.gross).toBe(240); expect(s.unit).toBe("j");
  });
  it("génère une écriture de paie équilibrée par mois (641/645/647 = 421/442/431/437)", () => {
    const a = computePayslip(base({ timesheets: days(["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"]), allowances: [{ date: "2026-10-06", meal: 10, transport: 0, travel: 0 }], settings: { ...DEFAULT_SETTINGS, ...BTP_SETTINGS, mensualisation: false, atRate: 4, prevoyanceSal: 1, prevoyanceEmp: 1.5 } }));
    const b = computePayslip(base({ employee: { ...base().employee, id: "e2", name: "Léa" }, timesheets: days(["2026-10-05"], 7) }));
    const e = payslipEntries([a, b], 2026);
    expect(e).toHaveLength(1); expect(isBalanced(e[0]!)).toBe(true);
    const sum = (acc: string, k: "debit" | "credit") => e[0]!.lines.filter((l) => l.account === acc).reduce((t, l) => t + l[k], 0);
    expect(sum("641100", "debit")).toBeCloseTo(a.gross + a.exemptTotal + b.gross, 2); expect(sum("421000", "credit")).toBeCloseTo(a.netToPay + b.netToPay, 2);
    expect(payslipEntries([a], 2025)).toHaveLength(0);
  });
  it("jeu de taux ajouté en base : janvier 2027 n'est plus périmé et applique les nouveaux taux", () => {
    const sets = mergeRateSets([{ from: "2027-01-01", label: "Taux au 1er janvier 2027", verifiedOn: "2027-01-03", sources: ["test"], rates: { ...RATE_DEFAULTS, passMonthly: 4100, smicHourly: 12.5 } }]);
    expect(ratesFor("2027-02", sets).stale).toBe(false); expect(ratesFor("2027-02", sets).set.r.passMonthly).toBe(4100); expect(ratesFor("2026-10", sets).set.r.smicHourly).toBe(12.31);
    const s = computePayslip({ ...base({ period: "2027-02", timesheets: days(["2027-02-01"], 8) }), rateSets: sets });
    expect(s.stale).toBe(false); expect(s.rates.label).toBe("Taux au 1er janvier 2027");
    const over = mergeRateSets([{ from: "2026-06-01", label: "Corrigé", verifiedOn: "2026-12-01", sources: [], rates: { ...RATE_DEFAULTS, smicHourly: 99 } }]);
    expect(ratesFor("2026-07", over).set.r.smicHourly).toBe(99); expect(over.filter((x) => x.from === "2026-06-01")).toHaveLength(1);
  });
});
