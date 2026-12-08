import { describe, expect, it } from "vitest";
import { assetDotation, assetEntries, carryForward, closingEntries, loanAccrued, loanEntries, loanSchedule, manualOpening, payrollEntries, vatSettlements, amortAccount } from "@/lib/accounting-close";
import { bankEntry, invoiceEntry, isBalanced, expenseEntry, numberEntries, checkFec, estimatedVatRate } from "@/lib/accounting";

const loan = { id: "abcdef12", label: "Prêt camion", principal: 12000, annualRate: 6, startDate: "2026-03-15", months: 12 };

describe("emprunts", () => {
  it("échéancier : mensualité constante, capital remboursé = principal", () => {
    const s = loanSchedule(loan);
    expect(s).toHaveLength(12); expect(s[0]!.date).toBe("2026-04-15"); expect(s[0]!.payment).toBeCloseTo(1032.8, 1);
    expect(s.reduce((a, p) => a + p.principal, 0)).toBeCloseTo(12000, 2); expect(s.at(-1)!.balance).toBe(0);
  });
  it("écritures : déblocage, échéances équilibrées, intérêts courus et extourne", () => {
    const y26 = loanEntries(loan, 2026), y27 = loanEntries(loan, 2027);
    expect(y26.entries.every(isBalanced)).toBe(true);
    expect(y26.entries.find((e) => e.source.endsWith(":0"))!.lines.map((l) => l.account)).toEqual(["512000", "164000"]);
    expect(y26.entries.filter((e) => /:\d+$/.test(e.source) && !e.source.endsWith(":0"))).toHaveLength(9);
    const icne = loanAccrued(loan, 2026); expect(icne).toBeGreaterThan(0);
    expect(y27.entries.find((e) => e.source.endsWith(":extourne"))!.lines[0]).toMatchObject({ account: "168800", debit: icne });
  });
});

describe("immobilisations", () => {
  const a = { id: "a1", label: "Mini-pelle", acquiredOn: "2026-10-12", costHt: 12000, durationYears: 5, account: "215400" };
  it("dotation au prorata du mois d'acquisition puis annuelle, plafonnée", () => {
    expect(assetDotation(a, 2026)).toBe(600); // 2400 × 3/12 (octobre, novembre, décembre)
    expect(assetDotation(a, 2027)).toBe(2400); expect(assetDotation(a, 2030)).toBe(2400); expect(assetDotation(a, 2031)).toBe(1800); expect(assetDotation(a, 2032)).toBe(0); expect(assetDotation(a, 2025)).toBe(0);
  });
  it("écriture 681120 / 28154", () => { const e = assetEntries([a], 2026)[0]!; expect(amortAccount("215400")).toBe("281540"); expect(e.lines).toEqual([{ account: "681120", debit: 600, credit: 0 }, { account: "281540", debit: 0, credit: 600 }]); });
  it("l'achat marqué va au compte d'immobilisation avec TVA 44562", () => {
    const e = expenseEntry({ id: "e1", name: "Mini-pelle", category: "Engins", supplier: "Loxam", spentOn: "2026-10-12", amountHt: 12000, tvaRate: 20 }, { asset: { account: "215400" } });
    expect(e.lines.map((l) => l.account)).toEqual(["215400", "44562", "401000"]);
  });
});

describe("paie", () => {
  it("rémunérations 641, charges 645, 421 et 431", () => {
    const e = payrollEntries([{ employeeId: "x", date: "2026-10-05", units: 100, wageRate: 15, costRate: 21 }, { employeeId: "y", date: "2026-10-06", units: 50, wageRate: 20, costRate: 28 }, { employeeId: "x", date: "2025-12-31", units: 5, wageRate: 1, costRate: 2 }], 2026);
    expect(e).toHaveLength(1); expect(e[0]!.date).toBe("2026-10-31");
    expect(e[0]!.lines).toEqual([{ account: "641000", debit: 2500, credit: 0 }, { account: "645000", debit: 1000, credit: 0 }, { account: "421000", debit: 0, credit: 2500 }, { account: "431000", debit: 0, credit: 1000 }]);
  });
  it("avec la paie comptabilisée, le virement de salaire solde 421 et l'URSSAF solde 431", () => {
    const t = (label: string) => bankEntry({ id: "t1", bookedOn: "2026-11-02", label, amount: -1000, matches: [], post: "Salaires & charges sociales" }, new Map(), new Map(), { kind: "societe", payroll: true }).lines.map((l) => l.account);
    expect(t("VIR SALAIRE")).toContain("421000"); expect(t("PRLV URSSAF")).toContain("431000");
  });
});

describe("stocks, FNP, extourne", () => {
  it("stock final, annulation du stock initial, FNP et extourne l'année suivante", () => {
    const items = [{ id: "s1", kind: "stock" as const, label: "Matériaux", account: "310000", amountHt: 4000, vat: 0 }, { id: "f1", kind: "fnp" as const, label: "Électricité", account: "606100", amountHt: 500, vat: 100 }];
    const e = closingEntries(items, [], 2026, { "310000": 3000 });
    expect(e.every(isBalanced)).toBe(true);
    expect(e.find((x) => x.source === "stockini:310000")!.lines).toEqual([{ account: "603100", debit: 3000, credit: 0 }, { account: "310000", debit: 0, credit: 3000 }]);
    expect(e.find((x) => x.source === "stockfin:s1")!.lines).toEqual([{ account: "310000", debit: 4000, credit: 0 }, { account: "603100", debit: 0, credit: 4000 }]);
    expect(e.find((x) => x.source === "inv:f1")!.lines.map((l) => l.account)).toEqual(["606100", "44586", "408100"]);
    const next = closingEntries([], items, 2027, {}), ext = next.find((x) => x.source === "ext:f1")!;
    expect(ext.date).toBe("2027-01-01"); expect(ext.lines[2]).toMatchObject({ account: "408100", debit: 600 }); expect(next.some((x) => x.source.startsWith("stock"))).toBe(false);
  });
});

describe("ouverture", () => {
  it("report à nouveau : bilan repris avec tiers, résultat en 120", () => {
    const prev = [
      { compteNum: "512000", auxNum: null, auxLib: null, debit: 6000, credit: 0, ecritureDate: "2026-05-01" },
      { compteNum: "411000", auxNum: "CDURAND", auxLib: "Durand", debit: 1200, credit: 0, ecritureDate: "2026-06-01" },
      { compteNum: "101000", auxNum: null, auxLib: null, debit: 0, credit: 1000, ecritureDate: "2026-01-01" },
      { compteNum: "704000", auxNum: null, auxLib: null, debit: 0, credit: 6200, ecritureDate: "2026-06-01" },
      { compteNum: "606000", auxNum: null, auxLib: null, debit: 2200, credit: 0, ecritureDate: "2026-07-01" },
      { compteNum: "401000", auxNum: "FLOXAM", auxLib: "Loxam", debit: 0, credit: 2200, ecritureDate: "2026-07-01" },
    ];
    const e = carryForward(prev, 2027)!;
    expect(isBalanced(e)).toBe(true); expect(e.journal).toBe("AN");
    expect(e.lines.find((l) => l.account === "411000")).toMatchObject({ aux: "CDURAND", debit: 1200 });
    expect(e.lines.find((l) => l.account === "120000")).toMatchObject({ credit: 4000 });
    expect(e.lines.some((l) => l.account.startsWith("7") || l.account.startsWith("6"))).toBe(false);
  });
  it("bilan d'ouverture saisi : accepté s'il est équilibré, refusé sinon", () => {
    const rows = [{ id: "1", account: "512000", label: "", debit: 1000, credit: 0 }, { id: "2", account: "101000", label: "", debit: 0, credit: 1000 }];
    expect(isBalanced(manualOpening(rows, 2026)!)).toBe(true);
    expect(() => manualOpening([rows[0]!], 2026)).toThrow(/déséquilibré/);
  });
});

describe("TVA", () => {
  const inv = (vatAcc: string) => invoiceEntry({ id: "i1", number: "F1", issueDate: "2026-10-03", client: "Durand", kind: "Facture", totalHt: 1000, vat: 200, creditFor: null }, vatAcc);
  it("facture : TVA en attente 44574 ; l'encaissement la rend exigible", () => {
    expect(inv("44574").lines.map((l) => l.account)).toEqual(["411000", "704000", "44574"]);
    const b = bankEntry({ id: "t1", bookedOn: "2026-10-20", label: "VIR DURAND", amount: 600, matches: [{ invoiceId: "i1", expenseId: null, amount: 600 }], post: null }, new Map([["i1", { client: "Durand", vat: 200, ttc: 1200 }]]), new Map(), { kind: "societe", onReceipts: true });
    expect(isBalanced(b)).toBe(true); expect(b.lines.filter((l) => l.account === "44571")[0]).toMatchObject({ credit: 100 }); expect(b.lines.filter((l) => l.account === "44574")[0]).toMatchObject({ debit: 100 });
  });
  it("dépense de relevé sans facture : TVA estimée seulement si assujetti", () => {
    const t = { id: "t2", bookedOn: "2026-10-21", label: "STATION TOTAL", amount: -120, matches: [], post: "Carburant" };
    expect(estimatedVatRate("Carburant")).toBe(20);
    expect(bankEntry(t, new Map(), new Map(), { kind: "societe", reel: true }).lines.map((l) => [l.account, l.debit])).toEqual([["512000", 0], ["606220", 100], ["44566", 20]]);
    expect(bankEntry(t, new Map(), new Map(), { kind: "societe", reel: false }).lines.map((l) => l.account)).toEqual(["512000", "606220"]);
  });
  it("règlement mensuel : collectée contre déductible, dette 44551 puis crédit reporté", () => {
    const vt = invoiceEntry({ id: "i1", number: "F1", issueDate: "2026-10-03", client: "D", kind: "Facture", totalHt: 1000, vat: 200, creditFor: null }, "44571");
    const ac = expenseEntry({ id: "e1", name: "Achat", category: "Matériaux", supplier: "F", spentOn: "2026-11-05", amountHt: 2000, tvaRate: 20 });
    const s = vatSettlements([vt, ac], "mensuelle", 2026, 0);
    expect(s).toHaveLength(2); expect(s.every(isBalanced)).toBe(true);
    expect(s[0]!.lines).toEqual([{ account: "44571", debit: 200, credit: 0 }, { account: "44551", debit: 0, credit: 200 }]);
    expect(s[1]!.lines).toEqual([{ account: "44566", debit: 0, credit: 400 }, { account: "44567", debit: 400, credit: 0 }]);
    const dec = vatSettlements([vt, ac], "mensuelle", 2026, 0).at(-1)!; expect(dec.date).toBe("2026-11-30");
    const withCredit = vatSettlements([vt], "mensuelle", 2026, 150)[0]!; // crédit antérieur de 150 imputé
    expect(withCredit.lines).toEqual([{ account: "44571", debit: 200, credit: 0 }, { account: "44567", debit: 0, credit: 150 }, { account: "44551", debit: 0, credit: 50 }]);
  });
  it("autoliquidation : TVA collectée et déductible égales", () => {
    const e = expenseEntry({ id: "e2", name: "Sous-traitance", category: "Sous-traitance", supplier: "Maçon", spentOn: "2026-10-05", amountHt: 1000, tvaRate: 0 }, { autoliqRate: 20 });
    expect(isBalanced(e)).toBe(true); expect(e.lines.map((l) => l.account)).toEqual(["611000", "44566", "44571", "401000"]);
  });
  it("l'ensemble du FEC reste équilibré avec les écritures de clôture", () => {
    const rows = numberEntries([...assetEntries([{ id: "a", label: "x", acquiredOn: "2026-02-01", costHt: 1200, durationYears: 3, account: "218300" }], 2026), ...loanEntries(loan, 2026).entries], 2026).map((r) => ({ ...r, validDate: "2026-12-31" }));
    expect(checkFec(rows, 2026).errors).toEqual([]);
  });
});
