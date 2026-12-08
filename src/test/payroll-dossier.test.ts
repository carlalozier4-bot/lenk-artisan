import { describe, expect, it } from "vitest";
import { computePayslip, DEFAULT_SETTINGS, type PayInput } from "@/lib/payroll";
import { daysUntil, obligations, payrollBook, payrollChecks, payrollCsv, type DossierInput, type DossierSlip } from "@/lib/payroll-dossier";

const inp = (period: string): PayInput => ({ period, employer: { name: "T", siret: "1", address: "a" }, employee: { id: "e", name: "Paul", payMode: "hourly", payRate: 15, category: "ouvrier", emploi: "Maçon", coefficient: "", hireDate: "2024-01-01", pasRate: 5, ssn: "1 85 01 75 123 456 78" }, settings: { ...DEFAULT_SETTINGS, mensualisation: false, ape: "4120A", urssaf: "X", atRate: 4 }, timesheets: [{ date: `${period}-05`, hours: 8, days: 0 }, { date: `${period}-06`, hours: 8, days: 0 }], absences: [], allowances: [], cumul: { gross: 0, netTaxable: 0, hsExempt: 0, cpAcquired: 0, cpTaken: 0 } });
const slip = (period: string, status: "draft" | "validated"): DossierSlip => ({ employeeId: "e", name: "Paul", period, status, snapshot: computePayslip(inp(period)) });
const base = (slips: DossierSlip[], over: Partial<DossierInput> = {}): DossierInput => ({ year: 2026, settings: { ...DEFAULT_SETTINGS, mensualisation: false, ape: "4120A", urssaf: "X", atRate: 4 }, yearValidated: false, slips, employees: [{ id: "e", name: "Paul", ssn: "1 85", emploi: "Maçon", hireDate: "2024-01-01", pasRate: 5 }], workedMonths: slips.map((s) => ({ period: s.period, employees: 1 })), absencesWithoutPayslip: 0, ...over });

describe("dossier paie et obligations", () => {
  it("DSN le 15 (moins de 50 salariés) et le 5 (50 et plus), TVA et IS selon le régime", () => {
    const o = obligations({ today: "2026-11-16", societe: true, kind: "societe", tvaReel: true, periodicity: "mensuelle", dueDay: 20, employees: 3 });
    expect(o.find((x) => x.id === "dsn")!.due).toBe("2026-12-15"); expect(o.find((x) => x.id === "tva")!.due).toBe("2026-11-20");
    expect(o.find((x) => x.id === "is-acompte")!.due).toBe("2026-12-15"); expect(o.find((x) => x.id === "is-solde")!.due).toBe("2027-05-15"); expect(o.find((x) => x.id === "taux")!.due).toBe("2027-01-01");
    expect(obligations({ today: "2026-11-16", societe: true, kind: "societe", tvaReel: false, periodicity: null, dueDay: null, employees: 60 }).find((x) => x.id === "dsn")!.due).toBe("2026-12-05");
    const micro = obligations({ today: "2026-11-16", societe: false, kind: "micro", tvaReel: false, periodicity: null, dueDay: null, employees: 0 });
    expect(micro.some((x) => x.id === "dsn" || x.id === "is-solde" || x.id === "tva")).toBe(false); expect(daysUntil("2026-11-20", "2026-11-16")).toBe(4);
  });
  it("liasse : 2e jour ouvré après le 1er mai", () => { const o = obligations({ today: "2027-02-01", societe: true, kind: "societe", tvaReel: true, periodicity: "trimestrielle", dueDay: 24, employees: 0 }).find((x) => x.id === "liasse")!; expect(o.due).toBe("2027-05-04"); });
  it("contrôles : mois pointés non validés, brouillons, fiches et paramètres incomplets, taux périmés", () => {
    const ok = payrollChecks(base([slip("2026-09", "validated"), slip("2026-10", "validated")]), "2026-11-16");
    expect(ok.filter((c) => !c.ok).map((c) => c.label)).toEqual([]);
    const bad = payrollChecks(base([slip("2026-09", "validated"), slip("2026-10", "draft")], { workedMonths: [{ period: "2026-09", employees: 1 }, { period: "2026-10", employees: 1 }, { period: "2026-08", employees: 1 }], settings: { ...DEFAULT_SETTINGS, mensualisation: false }, employees: [{ id: "e", name: "Paul", ssn: "", emploi: "", hireDate: "", pasRate: 0 }] }), "2026-11-16");
    expect(bad.filter((c) => !c.ok)).toHaveLength(4); expect(bad[0]!.detail).toMatch(/08\/2026/);
    expect(payrollChecks(base([], { year: 2027 }), "2027-06-01").find((c) => /Taux de paie 2027/.test(c.label))!.ok).toBe(false);
  });
  it("livre de paie : totaux par mois et CSV avec taux appliqués", () => {
    const book = payrollBook([slip("2026-10", "validated"), slip("2026-10", "draft")]);
    expect(book).toHaveLength(1); expect(book[0]!.slips).toBe(2); expect(book[0]!.validated).toBe(1); expect(book[0]!.gross).toBeCloseTo(2 * 240, 2);
    const files = payrollCsv([slip("2026-10", "validated")], 2026); expect(files.map((f) => f.name)).toEqual(["08_livre_de_paie_2026.csv", "09_cotisations_detail_2026.csv"]);
    expect(files[0]!.text).toMatch(/Taux au 1er juin 2026/); expect(files[1]!.text).toMatch(/RGDU/);
  });
});
