import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, computePayslip, payDate, type PayInput } from "@/lib/payroll";

const mk = (rate: number, hours: number, over: Partial<PayInput["employee"]> = {}): PayInput => ({
  period: "2026-09", employer: { name: "T", siret: "12345678900011", address: "1 rue X" },
  employee: { id: "e", name: "Paul", payMode: "hourly", payRate: rate, category: "ouvrier", emploi: "Maçon", coefficient: "", hireDate: "2024-01-01", pasRate: 0, ssn: "1 85 01 75 123 456 78", ...over },
  settings: { ...DEFAULT_SETTINGS, ape: "4120A", urssaf: "X", atRate: 4 },
  timesheets: Array.from({ length: Math.ceil(hours / 7) }, (_, i) => ({ date: `2026-09-${String(1 + i + Math.floor(i / 5) * 2).padStart(2, "0")}`, hours: Math.min(7, hours - i * 7), days: 0 })),
  absences: [], allowances: [], cumul: { gross: 0, netTaxable: 0, hsExempt: 0, cpAcquired: 0, cpTaken: 0 },
});

describe("conformité du bulletin", () => {
  it("la CET n'est due qu'au-dessus du plafond de la Sécurité sociale", () => {
    expect(computePayslip(mk(15, 140)).contributions.some((c) => c.code === "CET")).toBe(false);
    expect(computePayslip(mk(60, 140)).contributions.some((c) => c.code === "CET")).toBe(true);
  });
  it("signale un taux horaire inférieur au SMIC et un n° de sécurité sociale incohérent", () => {
    expect(computePayslip(mk(11, 140)).warnings.some((w) => w.includes("inférieur au SMIC"))).toBe(true);
    expect(computePayslip(mk(15, 140)).warnings.some((w) => w.includes("inférieur au SMIC"))).toBe(false);
    expect(computePayslip(mk(15, 140, { ssn: "123" })).warnings.some((w) => w.includes("format inhabituel"))).toBe(true);
  });
  it("affiche la date de paiement : jour choisi, sinon fin de mois", () => {
    expect(payDate("2026-02", 0)).toBe("2026-02-28");
    expect(payDate("2026-02", 31)).toBe("2026-02-28");
    expect(payDate("2026-09", 5)).toBe("2026-09-05");
    expect(computePayslip(mk(15, 140)).paymentDate).toBe("2026-09-30");
  });
});

describe("mensualisation, primes et panier", () => {
  const ts = (extra: { date: string; hours: number }[] = []) => [...Array.from({ length: 5 }, (_, i) => ({ date: `2026-09-${String(1 + i).padStart(2, "0")}`, hours: 7, days: 0 })), ...extra.map((x) => ({ ...x, days: 0 }))];
  const run = (over: Partial<PayInput> = {}, emp: Partial<PayInput["employee"]> = {}) => computePayslip({ ...mk(15, 0, emp), timesheets: ts(), ...over });

  it("paie 151,67 h par mois pour un temps plein, quel que soit le pointage", () => {
    const s = run();
    expect(s.earnings[0]).toMatchObject({ qty: 151.67, rate: 15 });
    expect(s.earnings[0]!.amount).toBeCloseTo(2275.05, 2);
    expect(s.earnings[0]!.label).toContain("mensualisé");
  });
  it("heures supplémentaires par tranche en plus du salaire mensualisé : 25 % jusqu'à la 43e heure, 50 % au-delà", () => {
    const s = run({ timesheets: [...[7, 8, 9, 10, 11].map((d) => ({ date: `2026-09-${String(d).padStart(2, "0")}`, hours: 9, days: 0 }))] });
    expect(s.overtime25).toBe(8); expect(s.overtime50).toBe(2);
    expect(s.earnings.find((l) => l.label.includes("25 %"))!.amount).toBeCloseTo(8 * 15 * 1.25, 2);
    expect(s.earnings.find((l) => l.label.includes("50 %"))!.amount).toBeCloseTo(2 * 15 * 1.5, 2);
  });
  it("une absence non rémunérée est déduite des heures mensualisées", () => {
    const s = run({ absences: [{ kind: "sans_solde", start: "2026-09-14", end: "2026-09-15", days: 2, maintienPct: 0 }] });
    expect(s.earnings[0]!.qty).toBeCloseTo(151.67 - 14, 2);
  });
  it("prime d'assiduité : soumise à cotisations, réduite des jours d'absence non rémunérée", () => {
    const full = run({}, { primeAssiduite: 100 });
    expect(full.earnings.find((l) => l.label.startsWith("Prime d'assiduité"))!.amount).toBe(100);
    expect(full.gross).toBeCloseTo(2275.05 + 100, 2);
    const cut = run({ absences: [{ kind: "sans_solde", start: "2026-09-14", end: "2026-09-15", days: 2, maintienPct: 0 }] }, { primeAssiduite: 100 });
    expect(cut.earnings.find((l) => l.label.startsWith("Prime d'assiduité"))!.amount).toBeCloseTo(90.77, 2);
  });
  it("panier repas : exonéré dans la limite par repas, surplus soumis à cotisations", () => {
    const s = run({ allowances: [{ date: "2026-09-03", meal: 12, transport: 0, travel: 0 }, { date: "2026-09-04", meal: 9, transport: 0, travel: 0 }] });
    expect(s.exempt.find((l) => l.label.includes("panier"))!.amount).toBeCloseTo(10.4 + 9, 2);
    expect(s.earnings.find((l) => l.label.startsWith("Panier repas"))!.amount).toBeCloseTo(1.6, 2);
  });
  it("la mensualisation peut être désactivée (paie des heures pointées)", () => {
    const s = run({ settings: { ...mk(15, 0).settings, mensualisation: false } });
    expect(s.earnings[0]!.qty).toBe(35);
  });
});

describe("temps partiel, retenues et fin de contrat", () => {
  const week = (hoursPerDay: number[]) => hoursPerDay.map((h, i) => ({ date: `2026-09-${String(7 + i).padStart(2, "0")}`, hours: h, days: 0 }));
  const run = (emp: Partial<PayInput["employee"]>, timesheets = week([7, 7, 7, 7, 7]), extra: Partial<PayInput> = {}) => computePayslip({ ...mk(15, 0, emp), timesheets, ...extra });

  it("heures complémentaires : 10 % jusqu'au dixième du contrat, 25 % au-delà, jamais au-delà de 35 h", () => {
    // contrat 20 h : dixième = 2 h ; semaine de 25 h -> 2 h à 10 %, 3 h à 25 %
    const s = run({ weeklyHours: 20 }, week([5, 5, 5, 5, 5]));
    expect(s.earnings.find((l) => l.label.includes("complémentaires majorées à 10 %"))).toMatchObject({ qty: 2 });
    expect(s.earnings.find((l) => l.label.includes("complémentaires majorées à 25 %"))).toMatchObject({ qty: 3 });
    expect(s.overtime25).toBe(0);
    // salaire mensualisé sur 20 h : 86,67 h
    expect(s.earnings[0]!.qty).toBeCloseTo(86.67, 2);
    expect(s.warnings.some((w) => w.includes("au-delà de la limite de 10 %"))).toBe(true);
  });
  it("la limite passe au tiers si un accord de branche le prévoit", () => {
    const s = run({ weeklyHours: 21 }, week([5, 5, 5, 5, 5]), { settings: { ...mk(15, 0).settings, heuresCompl33: true } });
    expect(s.warnings.some((w) => w.includes("complémentaires au-delà"))).toBe(false);
  });
  it("une retenue réduit le net payé après le prélèvement à la source et reste balancée en comptabilité", () => {
    const base = run({});
    const s = run({ adjustments: [{ period: "2026-09", label: "Saisie sur salaire", amount: 120, kind: "retenue" }] });
    expect(s.netToPay).toBeCloseTo(base.netToPay, 2);
    expect(s.netPaid).toBeCloseTo(base.netToPay - 120, 2);
    expect(s.retenues).toEqual([{ label: "Saisie sur salaire", amount: 120 }]);
  });
  it("éléments de fin de contrat : soumis ajoutés au brut, non soumis ajoutés au net, avec avertissement", () => {
    const base = run({});
    const s = run({ adjustments: [{ period: "2026-09", label: "Indemnité de fin de CDD", amount: 500, kind: "soumis" }, { period: "2026-09", label: "Indemnité de rupture", amount: 300, kind: "non_soumis" }, { period: "2026-10", label: "Autre mois", amount: 999, kind: "soumis" }] });
    expect(s.gross).toBeCloseTo(base.gross + 500, 2);
    expect(s.exempt.some((l) => l.label === "Indemnité de rupture" && l.amount === 300)).toBe(true);
    expect(s.earnings.some((l) => l.label === "Autre mois")).toBe(false);
    expect(s.warnings.some((w) => w.includes("Indemnité de rupture"))).toBe(true);
  });
  it("avertit pour un apprenti et pour un CDD sans élément de fin de contrat", () => {
    expect(run({ contract: "apprenti" }).warnings.some((w) => w.includes("apprentissage"))).toBe(true);
    expect(run({ contract: "cdd" }).warnings.some((w) => w.includes("fin de contrat"))).toBe(true);
  });
});

import { payslipEntries } from "@/lib/payroll";
describe("écritures de paie avec retenue", () => {
  it("restent équilibrées et isolent la retenue au compte 427", () => {
    const s = computePayslip({ ...mk(15, 0), timesheets: [{ date: "2026-09-07", hours: 7, days: 0 }], employee: { ...mk(15, 0).employee, adjustments: [{ period: "2026-09", label: "Saisie", amount: 100, kind: "retenue" }] } });
    const [e] = payslipEntries([s], 2026);
    const d = e!.lines.reduce((t, l) => t + l.debit, 0), c = e!.lines.reduce((t, l) => t + l.credit, 0);
    expect(Math.abs(d - c)).toBeLessThan(0.011);
    expect(e!.lines.find((l) => l.account === "427000")!.credit).toBeCloseTo(100, 2);
  });
});
