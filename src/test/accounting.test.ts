import { describe, expect, it } from "vitest";
import { bankEntry, buildFec, checkFec, expenseEntry, invoiceEntry, isBalanced, isSociete, lettering, numberEntries, openingEntry, tiers, trialBalance, type Entry } from "@/lib/accounting";

const inv = { id: "i1", number: "F-1", issueDate: "2026-10-02", client: "Duval Bâtiment", kind: "Situation", totalHt: 1000, vat: 200, creditFor: null };
const invMap = new Map([["i1", { client: "Duval Bâtiment" }]]);

describe("comptabilité en partie double", () => {
  it("facture, avoir, dépense : écritures équilibrées avec TVA", () => {
    const f = invoiceEntry(inv);
    expect(f.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([["411000", 1200, 0], ["704000", 0, 1000], ["44571", 0, 200]]);
    const a = invoiceEntry({ ...inv, kind: "Avoir" });
    expect(a.lines[0]).toMatchObject({ debit: 0, credit: 1200 });
    const e = expenseEntry({ id: "e1", name: "Peinture", category: "Matériaux", supplier: "Brico Pro", spentOn: "2026-10-03", amountHt: 100, tvaRate: 20 });
    expect(e.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([["601000", 100, 0], ["44566", 20, 0], ["401000", 0, 120]]);
    for (const x of [f, a, e]) expect(isBalanced(x)).toBe(true);
  });
  it("banque : règlement client rapproché + reste en poste ou en compte d'attente", () => {
    const b = bankEntry({ id: "t1", bookedOn: "2026-10-20", label: "VIR DUVAL", amount: 1500, matches: [{ invoiceId: "i1", expenseId: null, amount: 1200 }], post: null }, invMap, new Map());
    expect(b.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([["512000", 1500, 0], ["411000", 0, 1200], ["471000", 0, 300]]);
    const c = bankEntry({ id: "t2", bookedOn: "2026-10-21", label: "CB TOTALENERGIES", amount: -80.5, matches: [], post: "Carburant" }, invMap, new Map());
    expect(c.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([["512000", 0, 80.5], ["606220", 80.5, 0]]);
    const d = bankEntry({ id: "t3", bookedOn: "2026-10-22", label: "PRLV IMPOTS TVA DECLARATION", amount: -4120, matches: [], post: "Impôts, taxes & TVA" }, invMap, new Map());
    expect(d.lines[1]!.account).toBe("44551");
    for (const x of [b, c, d]) expect(isBalanced(x)).toBe(true);
  });
  it("lettrage seulement quand facture et règlement s'annulent ; FEC conforme (18 colonnes, dates, virgule)", () => {
    const entries: Entry[] = [invoiceEntry(inv), bankEntry({ id: "t1", bookedOn: "2026-10-20", label: "VIR DUVAL", amount: 1200, matches: [{ invoiceId: "i1", expenseId: null, amount: 1200 }], post: null }, invMap, new Map()), openingEntry({ accountId: "a", date: "2026-01-01", amount: 500 })];
    const rows = numberEntries(entries, 2026).map((r) => ({ ...r, validDate: "2026-12-31" }));
    expect(rows[0]!.journalCode).toBe("AN");
    expect([...lettering(rows).values()].map((v) => v.code)).toEqual(["AA", "AA"]);
    expect(checkFec(rows, 2026).errors).toEqual([]);
    const fec = buildFec(rows, { siren: "123 456 789", year: 2026 });
    expect(fec.fileName).toBe("123456789FEC20261231.txt");
    const lines = fec.text.split("\r\n").filter(Boolean);
    expect(lines[0]!.split("\t")).toHaveLength(18);
    expect(lines.slice(1).every((l) => l.split("\t").length === 18)).toBe(true);
    expect(lines.some((l) => l.includes("\t1200,00\t") || l.includes("\t1200,00\t"))).toBe(true);
    expect(lines[1]).toContain("20260101");
  });
  it("détecte un déséquilibre, un exercice non validé, le compte d'attente ; balance et mode société", () => {
    const rows = numberEntries([bankEntry({ id: "t", bookedOn: "2026-10-20", label: "X", amount: 10, matches: [], post: null }, invMap, new Map())], 2026);
    rows[0]!.debit = 11;
    const r = checkFec(rows, 2026);
    expect(r.errors.some((e) => e.includes("déséquilibrée"))).toBe(true);
    expect(r.errors.some((e) => e.includes("non validé"))).toBe(true);
    expect(r.warnings.some((w) => w.includes("471"))).toBe(true);
    expect(trialBalance(rows).map((b) => b.account)).toEqual(["471000", "512000"]);
    expect(tiers("C", "Société Générale & Fils").aux).toBe("CSOCIETEGEN");
    expect(isSociete({ tax_regime: "societe_is" })).toBe(true);
    expect(isSociete({ tax_regime: "micro_classique" })).toBe(false);
  });
});

import { accountForLabel, bankEntry as bankEntry2, entrySignature, isBalanced as isBal2, manualEntry, numberEntries as numberEntries2 } from "@/lib/accounting";

describe("automatisme : saisies manuelles et comptes spécifiques", () => {
  const m = (o: Partial<Parameters<typeof manualEntry>[0]> = {}) => manualEntry({ id: "abcdef12-0000", kind: "recette", reversal: false, date: "2026-10-12", label: "Acompte client", counterparty: "M. Durand", amountTtc: 1200, mode: "especes", reference: "", vatRate: 20, ...o });
  it("recette en espèces : caisse 530, travaux 704 HT, TVA collectée 44571", () => {
    const e = m(); expect(isBal2(e)).toBe(true); expect(e.journal).toBe("CA");
    expect(e.lines).toEqual([{ account: "530000", debit: 1200, credit: 0 }, { account: "704000", debit: 0, credit: 1000 }, { account: "44571", debit: 0, credit: 200 }]);
  });
  it("recette par chèque sans TVA (franchise) : banque 512, pas de TVA", () => {
    const e = m({ mode: "cheque", vatRate: 0 }); expect(e.journal).toBe("BQ"); expect(e.lines.map((l) => l.account)).toEqual(["512000", "704000"]);
  });
  it("achat : compte de charge selon le libellé, sans TVA déductible ; sinon 471", () => {
    const e = m({ kind: "achat", label: "Carburant station", counterparty: "", mode: "carte" });
    expect(e.lines).toEqual([{ account: "606220", debit: 1200, credit: 0 }, { account: "512000", debit: 0, credit: 1200 }]);
    expect(accountForLabel("Achat divers")).toBe("471000");
  });
  it("l'annulation inverse exactement l'écriture", () => {
    const o = m(), a = m({ reversal: true });
    expect(a.lines.map((l) => [l.account, l.credit, l.debit])).toEqual(o.lines.map((l) => [l.account, l.debit, l.credit])); expect(isBal2(a)).toBe(true);
  });
  it("apports : 455 en société, 108 en entreprise individuelle ; URSSAF en 645 ; prêt en 164", () => {
    const t = (post: string, label: string, amount: number, kind: "societe" | "ei" = "societe") => bankEntry2({ id: "t1", bookedOn: "2026-10-01", label, amount, matches: [], post }, new Map(), new Map(), { kind }).lines.map((l) => l.account);
    expect(t("Apports, prêts & virements internes", "VIR M. GERANT", 5000)).toContain("455000");
    expect(t("Apports, prêts & virements internes", "VIR M. GERANT", 5000, "ei")).toContain("108000");
    expect(t("Salaires & charges sociales", "PRLV URSSAF", -800)).toContain("645000");
    expect(t("Frais bancaires & financiers", "ECHEANCE PRET 123", -900)).toContain("164000");
  });
  it("l'empreinte ignore la numérotation mais voit un changement de montant", () => {
    const es = [m(), m({ id: "zzzz", amountTtc: 600 })], r1 = numberEntries2(es, 2026), r2 = numberEntries2([...es].reverse(), 2026);
    expect(entrySignature(r1)).toBe(entrySignature(r2));
    expect(entrySignature(r1)).not.toBe(entrySignature(numberEntries2([m(), m({ id: "zzzz", amountTtc: 601 })], 2026)));
  });
});

import { ALL_POSTS, EXPENSE_POSTS, INCOME_POSTS, resolvePost } from "@/lib/account-analysis";
describe("postes complets de rapprochement bancaire", () => {
  const e = (post: string, amount: number, kind: "societe" | "ei" = "societe") => bankEntry2({ id: "x", bookedOn: "2026-10-01", label: "OPERATION", amount, matches: [], post }, new Map(), new Map(), { kind });
  const acc = (en: ReturnType<typeof e>) => en.lines.filter((l) => l.account !== "512000").map((l) => l.account);
  it("chaque poste mène à un compte précis, jamais au compte d'attente (sauf Autres)", () => {
    for (const p of EXPENSE_POSTS) { if (p === "Autres dépenses") continue; expect(acc(e(p, -100)).every((a) => a !== "471000"), p).toBe(true); }
    for (const p of INCOME_POSTS) { if (p === "Autres recettes") continue; expect(acc(e(p, 100)).every((a) => a !== "471000"), p).toBe(true); }
  });
  it("toutes les écritures restent équilibrées", () => { for (const p of EXPENSE_POSTS) expect(isBal2(e(p, -120.5)), p).toBe(true); for (const p of INCOME_POSTS) expect(isBal2(e(p, 120.5)), p).toBe(true); });
  it("TVA payée solde la dette 44551 ; remboursement de TVA solde le crédit 44567", () => { expect(acc(e("TVA payée à l'État (déclaration)", -900))).toEqual(["44551"]); expect(acc(e("Remboursement de TVA (crédit de TVA)", 400))).toEqual(["44567"]); });
  it("emprunt débloqué, intérêts, immobilisation et virement interne", () => {
    expect(acc(e("Déblocage d'emprunt", 20000))).toEqual(["164000"]); expect(acc(e("Intérêts d'emprunt", -80))).toEqual(["661000"]);
    expect(acc(e("Achat de matériel, outillage durable & véhicules (immobilisations)", -3000))).toEqual(["218000"]);
    expect(acc(e("Virement interne entre mes comptes (sortie)", -500))).toEqual(["580000"]); expect(acc(e("Virement interne entre mes comptes (entrée)", 500))).toEqual(["580000"]);
  });
  it("l'impôt sur les bénéfices diffère selon société / entreprise individuelle", () => { expect(acc(e("Impôt sur les bénéfices (IS) & acomptes", -700))).toEqual(["444000"]); expect(acc(e("Impôt sur les bénéfices (IS) & acomptes", -700, "ei"))).toEqual(["108000"]); });
  it("les anciens postes sont conservés et un sens incohérent est corrigé", () => { expect(ALL_POSTS).toContain("Carburant"); expect(ALL_POSTS).toContain("Apports, prêts & virements internes"); expect(resolvePost("Déblocage d'emprunt", "achat")).toBe("Autres dépenses"); expect(new Set(ALL_POSTS).size).toBe(ALL_POSTS.length); });
});

import { reverseEntry } from "@/lib/accounting";
describe("contre-passation d'une ligne de relevé", () => {
  it("inverse exactement les comptes de l'écriture bancaire d'origine", () => {
    const orig = bankEntry2({ id: "t9", bookedOn: "2026-10-05", label: "VIR SUBVENTION", amount: 500, matches: [], post: "Subventions & aides" }, new Map(), new Map(), { kind: "societe" });
    const rev = reverseEntry(orig, { id: "l9", date: "2026-10-20", label: "VIR SUBVENTION", reason: "doublon de saisie" });
    expect(isBal2(rev)).toBe(true);
    for (const l of orig.lines) { const r = rev.lines.find((x) => x.account === l.account)!; expect([r.debit, r.credit]).toEqual([l.credit, l.debit]); }
    expect(rev.date).toBe("2026-10-20"); expect(rev.journal).toBe("BQ");
  });
});

import type { AccRow } from "@/lib/accounting";
describe("contrôles avant validation", () => {
  const row = (num: number, compte: string, debit: number, credit: number, source: string): AccRow => ({ ecritureNum: num, journalCode: "BQ", journalLib: "Banque", ecritureDate: "2026-05-02", compteNum: compte, compteLib: "x", auxNum: null, auxLib: null, pieceRef: "p", pieceDate: "2026-05-02", ecritureLib: "l", debit, credit, letKey: null, validDate: null, source, lineNo: 1, fiscalYear: 2026 });
  it("alerte sur une immobilisation de relevé sans TVA ni amortissement", () => {
    const w = checkFec([row(1, "218000", 3000, 0, "bank:a"), row(1, "512000", 0, 3000, "bank:a")], 2026).warnings.join(" ");
    expect(w).toContain("TVA déductible sur immobilisations"); expect(w).toContain("amortissements");
  });
  it("pas d'alerte quand la TVA sur immobilisations est présente", () => {
    const w = checkFec([row(1, "218000", 2500, 0, "bank:a"), row(1, "44562", 500, 0, "bank:a"), row(1, "512000", 0, 3000, "bank:a")], 2026).warnings.join(" ");
    expect(w).not.toContain("TVA déductible sur immobilisations");
  });
  it("alerte sur avoirs fournisseurs et virements internes déséquilibrés", () => {
    const w = checkFec([row(1, "512000", 200, 0, "bank:b"), row(1, "609000", 0, 200, "bank:b"), row(2, "580000", 0, 500, "bank:c"), row(2, "512000", 500, 0, "bank:c")], 2026).warnings.join(" ");
    expect(w).toContain("avoirs fournisseurs"); expect(w).toContain("virements internes");
  });
});

describe("dividendes", () => {
  const row = (n: number, c: string, d: number, k: number) => ({ ecritureNum: n, journalCode: "BQ", ecritureDate: "2026-06-30", compteNum: c, debit: d, credit: k, validDate: "2026-12-31", source: "bank:x" }) as unknown as Parameters<typeof checkFec>[0][number];
  it("le compte 457 a un libellé et avertit si des dividendes sont payés sans décision enregistrée", () => {
    const rep = checkFec([row(1, "457000", 1000, 0), row(1, "512000", 0, 1000)], 2026);
    expect(rep.warnings.some((w) => w.includes("dividendes"))).toBe(true);
    const ok = checkFec([row(1, "457000", 1000, 0), row(1, "512000", 0, 1000), row(2, "110000", 1000, 0), row(2, "457000", 0, 1000)], 2026);
    expect(ok.warnings.some((w) => w.includes("dividendes"))).toBe(false);
  });
});

import { validationBlocked } from "@/lib/accounting";
describe("validation de l'exercice", () => {
  it("impossible avant la fin de l'exercice, possible dès le lendemain", () => {
    expect(validationBlocked(2026, "2026-11-17")).toContain("31/12/2026");
    expect(validationBlocked(2026, "2026-12-31")).not.toBeNull();
    expect(validationBlocked(2026, "2027-01-01")).toBeNull();
    expect(validationBlocked(2025, "2026-11-17")).toBeNull();
  });
});
