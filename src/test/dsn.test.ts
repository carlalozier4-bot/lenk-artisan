import { describe, expect, it } from "vitest";
import { computePayslip, DEFAULT_SETTINGS, type PayInput } from "@/lib/payroll";
import { dsnDueDate, dsnIdentityGaps, dsnPrep, signalDeadline, type DsnInput, type DsnSlip } from "@/lib/dsn";

const inp = (): PayInput => ({ period: "2026-10", employer: { name: "T", siret: "98539820500015", address: "a" }, employee: { id: "e", name: "Paul", payMode: "hourly", payRate: 15, category: "ouvrier", emploi: "Maçon", coefficient: "", hireDate: "2024-01-01", pasRate: 5, ssn: "1 85" }, settings: { ...DEFAULT_SETTINGS, ape: "4120A", urssaf: "X", atRate: 4 }, timesheets: [{ date: "2026-10-05", hours: 8, days: 0 }], absences: [], allowances: [], cumul: { gross: 0, netTaxable: 0, hsExempt: 0, cpAcquired: 0, cpTaken: 0 } });
const slip = (status: DsnSlip["status"], ssn = "1 85"): DsnSlip => ({ name: "Paul", employeeId: "e", status, snapshot: computePayslip(inp()), ssn });
const input = (slips: DsnSlip[], over: Partial<DsnInput> = {}): DsnInput => ({ period: "2026-10", today: "2026-11-16", employer: { name: "T", siret: "98539820500015", address: "a" }, settings: { ...DEFAULT_SETTINGS, ape: "4120A", urssaf: "X", atRate: 4 }, slips, absences: [], employees: 1, ...over });

describe("préparation DSN", () => {
  it("échéance : le 15 (moins de 50 salariés) ou le 5 (50 et plus), reportée au jour ouvré", () => {
    expect(dsnDueDate("2026-10", false)).toBe("2026-11-16"); // 15/11/2026 = dimanche
    expect(dsnDueDate("2026-10", true)).toBe("2026-11-05");
    expect(dsnDueDate("2026-12", false)).toBe("2027-01-15");
  });
  it("délai de signalement d'arrêt : 5 jours ouvrés", () => { expect(signalDeadline("2026-10-19")).toBe("2026-10-26"); expect(signalDeadline("2026-10-22")).toBe("2026-10-29"); });
  it("bloque tant qu'un bulletin n'est pas validé, ou si SIRET invalide, et signale les données manquantes", () => {
    expect(dsnPrep(input([slip("validated")])).blockers).toEqual([]);
    expect(dsnPrep(input([slip("draft")])).blockers.join(" ")).toMatch(/non validé/);
    expect(dsnPrep(input([slip("validated")], { employer: { name: "T", siret: "123", address: "" } })).blockers.join(" ")).toMatch(/SIRET/);
    expect(dsnPrep(input([slip("validated", "")], { settings: { ...DEFAULT_SETTINGS } })).warnings.join(" ")).toMatch(/APE.*URSSAF.*AT\/MP.*sécurité sociale/s);
  });
  it("répartit les montants par organisme et retombe sur le total des cotisations", () => {
    const s = slip("validated"), p = dsnPrep(input([s])), tot = p.orgs.reduce((t, o) => t + o.amount, 0);
    expect(tot).toBeCloseTo(s.snapshot.totalSal + s.snapshot.totalEmp + s.snapshot.pas, 1); expect(p.totals.gross).toBe(s.snapshot.gross);
  });
  it("liste les arrêts de travail du mois à signaler", () => {
    const p = dsnPrep(input([slip("validated")], { absences: [{ employeeId: "e", name: "Paul", kind: "maladie", start: "2026-10-19", end: "2026-10-21", days: 3 }, { employeeId: "e", name: "Paul", kind: "conge_paye", start: "2026-10-19", end: "2026-10-23", days: 5 }] }));
    expect(p.events).toHaveLength(1); expect(p.events[0]!.deadline).toBe("2026-10-26"); expect(p.events[0]!.overdue).toBe(true);
  });
  it("liste ce qui manque au dossier d'un salarié pour la DSN", () => {
    const full = { employeeId: "e", name: "Paul", ssn: "185057800608436", birthDate: "1985-05-01", birthPlace: "Lyon", address: "1 rue A", postalCode: "69000", city: "Lyon", contractType: "CDI", hireDate: "2024-01-01", contractEndDate: "" };
    expect(dsnIdentityGaps(full)).toEqual([]);
    expect(dsnIdentityGaps({ ...full, birthPlace: "", city: "", contractType: "CDD" }).join(" ")).toMatch(/lieu de naissance.*adresse complète.*fin du CDD/s);
    expect(dsnPrep(input([slip("validated")], { identities: [{ ...full, birthDate: "" }] })).warnings.join(" ")).toMatch(/Paul.*dossier salarié.*date de naissance/);
    expect(dsnPrep(input([slip("validated")], { identities: [full] })).warnings.join(" ")).not.toMatch(/dossier salarié/);
  });
});
