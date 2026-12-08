import { describe, expect, it } from "vitest";
import { computeDeclaration, guideBoxes, periodOf, tvaChecks, type TvaInvoice, type TvaPurchase } from "@/lib/tva-declaration";

const inv = (o: Partial<TvaInvoice> & { id: string }): TvaInvoice => ({ number: o.id, issueDate: "2026-09-10", client: "Client", kind: "Facture", status: "Émise", totalHt: 1000, vat: 200, taxMention: "", creditFor: null, ...o });
const buy = (o: Partial<TvaPurchase> & { id: string }): TvaPurchase => ({ src: "exp", label: "Achat", supplier: "Four", date: "2026-10-05", category: "Matériaux", ht: 500, ttc: 600, ...o });

describe("périodes", () => {
  it("mois et trimestres", () => {
    expect(periodOf("mensuelle", 2026, 2)).toMatchObject({ from: "2026-02-01", to: "2026-02-28" });
    expect(periodOf("trimestrielle", 2026, 4)).toMatchObject({ from: "2026-10-01", to: "2026-12-31" });
  });
});

describe("TVA collectée à l'encaissement", () => {
  const p = periodOf("mensuelle", 2026, 10);
  it("ne compte que ce qui est encaissé dans la période, au prorata", () => {
    const d = computeDeclaration({ period: p, basis: "encaissements", invoices: [inv({ id: "a" }), inv({ id: "b" })], payments: [{ invoiceId: "a", bookedOn: "2026-10-12", amount: 600 }, { invoiceId: "b", bookedOn: "2026-11-02", amount: 1200 }], purchases: [] });
    expect(d.l08).toEqual({ ht: 500, tva: 100 }); expect(d.l16).toBe(100); expect(d.A1).toBe(500);
  });
  it("option débits : facture entière à la date d'émission", () => {
    const d = computeDeclaration({ period: periodOf("mensuelle", 2026, 9), basis: "debits", invoices: [inv({ id: "a" })], payments: [], purchases: [] });
    expect(d.l08.tva).toBe(200);
  });
  it("ventile 10 % et 5,5 %, et ignore les brouillons", () => {
    const d = computeDeclaration({ period: p, basis: "debits", invoices: [inv({ id: "a", issueDate: "2026-10-03", totalHt: 1000, vat: 100 }), inv({ id: "b", issueDate: "2026-10-04", totalHt: 1000, vat: 55 }), inv({ id: "c", issueDate: "2026-10-05", status: "Brouillon" })], payments: [], purchases: [] });
    expect(d.l9B.tva).toBe(100); expect(d.l09.tva).toBe(55); expect(d.l08.tva).toBe(0); expect(d.l16).toBe(155);
  });
  it("un avoir réduit la TVA", () => {
    const d = computeDeclaration({ period: p, basis: "debits", invoices: [inv({ id: "a", issueDate: "2026-10-03" }), inv({ id: "av", kind: "Avoir", issueDate: "2026-10-20", totalHt: 300, vat: 60 })], payments: [], purchases: [] });
    expect(d.l16).toBe(140);
  });
  it("signale une facture payée sans rapprochement", () => {
    const d = computeDeclaration({ period: periodOf("mensuelle", 2026, 9), basis: "encaissements", invoices: [inv({ id: "a", status: "Payée" })], payments: [], purchases: [] });
    expect(d.l16).toBe(0); expect(d.flags.some((f) => f.level === "warn" && /rapproch/.test(f.text))).toBe(true);
  });
});

describe("TVA déductible, crédit et totaux", () => {
  const p = periodOf("mensuelle", 2026, 10);
  it("TVA à payer = ligne 16 − ligne 23", () => {
    const d = computeDeclaration({ period: p, basis: "debits", invoices: [inv({ id: "a", issueDate: "2026-10-03" })], payments: [], purchases: [buy({ id: "x" })], manual: { immobilisations: 20 } });
    expect(d.l20).toBe(100); expect(d.l23).toBe(120); expect(d.lTD).toBe(80); expect(d.l32).toBe(80); expect(d.l25).toBe(0);
  });
  it("crédit de TVA quand les achats dépassent les ventes", () => {
    const d = computeDeclaration({ period: p, basis: "debits", invoices: [], payments: [], purchases: [buy({ id: "x", ht: 1000, ttc: 1200 })], manual: { creditPrecedent: 50 } });
    expect(d.l25).toBe(250); expect(d.l27).toBe(250); expect(d.lTD).toBe(0);
    expect(guideBoxes(d).at(-1)!.boxes.map((b) => b.code)).toEqual(["25", "27"]);
  });
  it("le crédit antérieur est déduit", () => {
    const d = computeDeclaration({ period: p, basis: "debits", invoices: [inv({ id: "a", issueDate: "2026-10-03" })], payments: [], purchases: [], manual: { creditPrecedent: 150 } });
    expect(d.l23).toBe(150); expect(d.l28).toBe(50);
  });
});

describe("autoliquidation BTP", () => {
  const p = periodOf("mensuelle", 2026, 10);
  it("donneur d'ordre : base en A2 et en 08, TVA brute = TVA déductible (neutre)", () => {
    const d = computeDeclaration({ period: p, basis: "debits", invoices: [], payments: [], purchases: [buy({ id: "s", category: "Sous-traitance", ht: 1000, ttc: 1000 })] });
    expect(d.A2).toBe(1000); expect(d.l08).toEqual({ ht: 1000, tva: 200 }); expect(d.l20).toBe(200); expect(d.lTD).toBe(0); expect(d.l25).toBe(0);
  });
  it("taux 10 % et exclusion manuelle", () => {
    const d = computeDeclaration({ period: p, basis: "debits", invoices: [], payments: [], purchases: [buy({ id: "s", category: "Sous-traitance", ht: 1000, ttc: 1000 })], autoRate: 10 });
    expect(d.l9B).toEqual({ ht: 1000, tva: 100 });
    const e = computeDeclaration({ period: p, basis: "debits", invoices: [], payments: [], purchases: [buy({ id: "s", category: "Sous-traitance", ht: 1000, ttc: 1000 })], autoExclude: ["s"] });
    expect(e.A2).toBe(0); expect(e.l16).toBe(0);
  });
  it("sous-traitant : facture autoliquidée en E2, sans TVA", () => {
    const d = computeDeclaration({ period: p, basis: "debits", invoices: [inv({ id: "z", issueDate: "2026-10-04", vat: 0, taxMention: "Autoliquidation de la TVA - Art. 283-2 nonies du CGI" })], payments: [], purchases: [] });
    expect(d.E2).toBe(1000); expect(d.l16).toBe(0); expect(d.A1).toBe(0);
  });
  it("contrôles cohérents sur un cas simple", () => {
    const d = computeDeclaration({ period: p, basis: "debits", invoices: [inv({ id: "a", issueDate: "2026-10-03" })], payments: [], purchases: [buy({ id: "x" })] });
    expect(tvaChecks(d).every((c) => c.ok)).toBe(true);
  });
});

describe("fiche PDF", () => {
  it("se génère et commence par %PDF", async () => {
    const { buildTvaSheet } = await import("@/lib/tva-pdf");
    const d = computeDeclaration({ period: periodOf("mensuelle", 2026, 10), basis: "debits", invoices: [inv({ id: "a", issueDate: "2026-10-03" })], payments: [], purchases: [buy({ id: "x" }), buy({ id: "s", category: "Sous-traitance", ht: 800, ttc: 800 })] });
    const b = await buildTvaSheet(d, { name: "Test", siret: "12345678900011" }, "mensuelle");
    expect(String.fromCharCode(...b.slice(0, 4))).toBe("%PDF"); expect(b.length).toBeGreaterThan(2000);
  });
});

import { computeCa12, countdown, declarationWithCarry, dueDateOf, evolution } from "@/lib/tva-declaration";
import { LEGAL_FORMS, statusError as sErr, taxRegimesFor as taxFor } from "@/lib/company-status";
import { isSociete } from "@/lib/accounting";

describe("immobilisations, report du crédit, échéances", () => {
  it("l'achat marqué immobilisation va en ligne 19, pas en 20", () => {
    const d = computeDeclaration({ period: periodOf("mensuelle", 2026, 10), basis: "debits", invoices: [], payments: [], purchases: [buy({ id: "m", ht: 5000, ttc: 6000, isAsset: true }), buy({ id: "n" })] });
    expect(d.l19).toBe(1000); expect(d.l20).toBe(100); expect(d.l23).toBe(1100);
  });
  it("le crédit se reporte automatiquement d'un mois à l'autre", () => {
    const base = { basis: "debits" as const, invoices: [inv({ id: "a", issueDate: "2026-02-10" })], payments: [], purchases: [buy({ id: "x", date: "2026-01-10", ht: 1000, ttc: 1200 })] };
    const jan = declarationWithCarry(base, "mensuelle", 2026, 1);
    expect(jan.l25).toBe(200);
    const feb = declarationWithCarry(base, "mensuelle", 2026, 2);
    expect(feb.l22).toBe(200); expect(feb.l16).toBe(200); expect(feb.lTD).toBe(0); expect(feb.l27).toBe(0);
    const mar = declarationWithCarry(base, "mensuelle", 2026, 3, 50);
    expect(mar.carry).toBe(50);
  });
  it("date limite paramétrée, mois suivant, fin d'année et mois courts", () => {
    expect(dueDateOf("ca3", "2026-10-31", 19)).toBe("2026-11-19");
    expect(dueDateOf("ca3", "2026-12-31", 20)).toBe("2027-01-20");
    expect(dueDateOf("ca3", "2026-01-31", 31)).toBe("2026-02-28");
    expect(dueDateOf("ca3", "2026-10-31", null)).toBeNull();
    expect(dueDateOf("ca12", "2026-12-31", null)).toBe("2027-05-04");
  });
  it("compte à rebours", () => {
    expect(countdown("2026-11-19", new Date("2026-11-16T09:00:00"))).toMatchObject({ late: false, days: 3 });
    expect(countdown("2026-11-19", new Date("2026-11-21T12:00:00")).late).toBe(true);
  });
  it("évolution cumulée jour par jour", () => {
    const p = periodOf("mensuelle", 2026, 10);
    const d = computeDeclaration({ period: p, basis: "debits", invoices: [inv({ id: "a", issueDate: "2026-10-03" })], payments: [], purchases: [buy({ id: "x", date: "2026-10-05" })] });
    const ev = evolution(d, "2026-10-06");
    expect(ev).toHaveLength(6); expect(ev[2]!.collectee).toBe(200); expect(ev[2]!.deductible).toBe(0); expect(ev[5]).toMatchObject({ collectee: 200, deductible: 100, net: 100 });
  });
});

describe("CA12 réel simplifié", () => {
  const base = { basis: "debits" as const, invoices: [inv({ id: "a", issueDate: "2026-03-10", totalHt: 50000, vat: 10000 })], payments: [], purchases: [buy({ id: "x", date: "2026-04-10", ht: 20000, ttc: 24000 })] };
  it("TVA due, acomptes, solde et acomptes suivants", () => {
    const c = computeCa12(base, 2026, { juillet: 2200, decembre: 1600 });
    expect(c.tvaDue).toBe(6000); expect(c.solde).toBe(2200); expect(c.excedent).toBe(0);
    expect(c.prochains).toEqual({ juillet: 3300, decembre: 2400 });
    expect(c.boxes[0]!.boxes.map((b) => b.code)).toContain("5A");
  });
  it("excédent de versement et pas d'acompte sous 1000 €", () => {
    const c = computeCa12({ ...base, invoices: [inv({ id: "a", issueDate: "2026-03-10", totalHt: 25000, vat: 5000 })], purchases: [buy({ id: "x", date: "2026-04-10", ht: 20000, ttc: 24000 })] }, 2026, { juillet: 100, decembre: 100 });
    expect(c.credit).toBe(0); expect(c.tvaDue).toBe(1000); expect(c.excedent).toBe(0);
    const d = computeCa12({ ...base, invoices: [inv({ id: "a", issueDate: "2026-03-10", totalHt: 22000, vat: 4400 })] }, 2026, { juillet: 100, decembre: 100 });
    expect(d.tvaDue).toBe(400); expect(d.prochains).toBeNull(); expect(d.excedent).toBe(0);
    const e = computeCa12({ ...base, invoices: [] }, 2026, { juillet: 0, decembre: 0 }); expect(e.credit).toBe(4000);
  });
});

describe("statuts juridiques élargis", () => {
  it("toutes les formes hors association, entreprise individuelle comprise", () => {
    expect(LEGAL_FORMS.map((f) => f.value)).toEqual(expect.arrayContaining(["Micro-entreprise", "Entreprise individuelle (régime réel)", "SARL", "SAS", "EURL", "SASU", "SA", "SNC", "SCI"]));
    expect(taxFor("Entreprise individuelle (régime réel)").map((r) => r.value)).toEqual(["ei_reel"]);
    expect(sErr({ legal_form: "Entreprise individuelle (régime réel)", tax_regime: "ei_reel", tva_regime: "franchise", tva_periodicity: null })).toBeNull();
  });
  it("l'EI au réel a la comptabilité complète, pas la micro", () => {
    expect(isSociete({ tax_regime: "ei_reel" })).toBe(true); expect(isSociete({ tax_regime: "societe_is" })).toBe(true); expect(isSociete({ tax_regime: "micro_acre" })).toBe(false);
  });
});
