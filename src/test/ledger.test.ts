import { describe, expect, it } from "vitest";
import { balanceCheck, ledgerCsv, netTotal, normalizeLine, occurrenceKeys, quarterly, signed, type LedgerEntry } from "@/lib/ledger";

const e = (over: Partial<LedgerEntry>): LedgerEntry => ({ id: "x", seq: 1, kind: "recette", entryType: "ecriture", bookedOn: "2026-02-10", label: "Virement client", counterparty: "", amountTtc: 100, paymentMode: "virement", reference: "", source: "manuel", statementId: null, correctionOf: null, reason: "", createdAt: "", hash: "a".repeat(64), correctionSeq: null, annulledBySeq: null, post: "", postSource: "", statementStatus: null, ...over });

describe("livre des recettes", () => {
  it("déduit les annulations des totaux, par nature", () => {
    const list = [e({ amountTtc: 100 }), e({ seq: 2, amountTtc: 40 }), e({ seq: 3, entryType: "annulation", amountTtc: 40, correctionSeq: 2 }), e({ seq: 4, kind: "achat", amountTtc: 25.5 })];
    expect(netTotal(list, "recette")).toBe(100); expect(netTotal(list, "achat")).toBe(25.5);
    expect(signed(list[2]!)).toBe(-40);
  });
  it("ventile par trimestre, l'annulation comptant à sa date", () => {
    const list = [e({ bookedOn: "2026-01-15", amountTtc: 100 }), e({ seq: 2, bookedOn: "2026-05-02", amountTtc: 50 }), e({ seq: 3, bookedOn: "2026-08-20", entryType: "annulation", amountTtc: 50 })];
    const q = quarterly(list, 2026);
    expect(q.map((x) => x.recettes)).toEqual([100, 50, -50, 0]);
  });
  it("écarte les lignes lues par l'IA qui sont invalides", () => {
    const today = "2026-11-15";
    expect(normalizeLine({ date: "2026-11-03", label: " VIR  M DUPONT ", amount: 120.456, mode: "virement" }, today)).toEqual({ date: "2026-11-03", label: "VIR M DUPONT", amount: 120.46, mode: "virement" });
    expect(normalizeLine({ date: "2026-02-30", label: "x", amount: 1 }, today)).toBeNull();
    expect(normalizeLine({ date: "2027-01-01", label: "x", amount: 1 }, today)).toBeNull();
    expect(normalizeLine({ date: "2026-11-03", label: "x", amount: 0 }, today)).toBeNull();
    expect(normalizeLine({ date: "2026-11-03", label: "", amount: 5 }, today)).toBeNull();
    expect(normalizeLine({ date: "2026-11-03", label: "x", amount: "5" }, today)).toBeNull();
    expect(normalizeLine({ date: "2026-11-03", label: "x", amount: 5, mode: "bitcoin" }, today)?.mode).toBe("autre");
  });
  it("numérote les opérations identiques pour ne pas les confondre ni les doubler", () => {
    const l = { date: "2026-11-03", label: "Carte Leroy", amount: -10, mode: "carte" as const };
    const k = occurrenceKeys([l, l, { ...l, amount: -11 }]);
    expect(new Set(k).size).toBe(3); expect(k[0]!.endsWith("|1")).toBe(true); expect(k[1]!.endsWith("|2")).toBe(true);
  });
  it("contrôle ancien solde + opérations = nouveau solde", () => {
    expect(balanceCheck(1000, 1080, 80, 0)).toEqual({ status: "controle_ok", diff: 0 });
    expect(balanceCheck(1000, 1080, 70, 0).status).toBe("a_controler");
    expect(balanceCheck(1000, 1080, 80, 1).status).toBe("a_controler");
    expect(balanceCheck(null, 1080, 80, 0)).toEqual({ status: "a_controler", diff: null });
  });
  it("exporte un tableur avec l'état d'intégrité et les annulations en négatif", () => {
    const csv = ledgerCsv([e({ amountTtc: 12.5 }), e({ seq: 2, entryType: "annulation", amountTtc: 12.5, correctionSeq: 1, reason: "doublon de saisie" })], "recette", 2026, { company: "Ma société", siret: "123", ok: true, count: 2, lastHash: "abc" });
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("vérifiée"); expect(csv).toContain('"-12,50"'); expect(csv).toContain("doublon de saisie"); expect(csv).toContain('"Total net";"0,00"');
  });
});

import { totalsByCategory } from "@/lib/ledger";
describe("catégories du livre", () => {
  it("totaux nets par catégorie, annulées exclues, non classé en tête", () => {
    const rows = [e({ id: "1", amountTtc: 100, post: "Encaissements clients" }), e({ id: "2", amountTtc: 50, post: "Encaissements clients" }), e({ id: "3", amountTtc: 70 }), e({ id: "4", amountTtc: 30, post: "Subventions & aides", annulledBySeq: 9 }), e({ id: "5", entryType: "annulation", amountTtc: 30, post: "Subventions & aides" })];
    const t = totalsByCategory(rows, "recette");
    expect(t[0]).toEqual({ post: "Non classé", total: 70, count: 1 });
    expect(t.find((c) => c.post === "Encaissements clients")).toEqual({ post: "Encaissements clients", total: 150, count: 2 });
  });
  it("le CSV contient la catégorie", () => { expect(ledgerCsv([e({ post: "Subventions & aides" })], "recette", 2026, { company: "X", siret: "", ok: true, count: 1, lastHash: "h" })).toContain("Subventions & aides"); });
});
