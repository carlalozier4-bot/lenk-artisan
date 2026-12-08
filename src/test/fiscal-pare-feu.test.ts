import { describe, expect, it } from "vitest";
import {
  computePareFeu,
  microCeilingStatus,
  ruleAt,
  sumYear,
  vatFranchiseStatus,
  microStatusFor,
  vatStatusFor,
  type FiscalRule,
} from "@/lib/fiscal-pare-feu";

const rule = (
  key: string,
  value: number,
  from = "2026-01-01",
  to: string | null = null,
): FiscalRule => ({ key, value, valid_from: from, valid_to: to, label: key, source: "test" });
const base = rule("franchise_tva_services_base", 37500);
const major = rule("franchise_tva_services_majore", 41250);
const micro = rule("plafond_micro_services", 83600, "2026-01-01", "2029-01-01");

describe("règles datées", () => {
  it("choisit la règle applicable à la date", () => {
    const rules = [rule("k", 1, "2025-01-01", "2026-01-01"), rule("k", 2, "2026-01-01")];
    expect(ruleAt(rules, "k", "2025-06-01")?.value).toBe(1);
    expect(ruleAt(rules, "k", "2026-06-01")?.value).toBe(2);
    expect(ruleAt(rules, "k", "2024-06-01")).toBeUndefined();
    expect(ruleAt([micro], "plafond_micro_services", "2029-01-01")).toBeUndefined();
  });
});

describe("franchise de TVA", () => {
  const status = (revenueHT: number, vatRegime = "franchise") =>
    vatFranchiseStatus({ revenueHT, vatRegime, base, ceiling: major });
  it("ne s'applique pas si TVA facturée", () =>
    expect(status(99999, "reel").level).toBe("not_applicable"));
  it("ok sous 80 %", () => expect(status(29999).level).toBe("ok"));
  it("alerte à partir de 80 % du seuil de base", () => {
    expect(status(30000).level).toBe("watch");
    expect(status(37500).level).toBe("watch");
  });
  it("dépassement du seuil de base, puis du seuil majoré", () => {
    expect(status(37500.01).level).toBe("over_base");
    expect(status(41250).level).toBe("over_base");
    expect(status(41250.01).level).toBe("over_ceiling");
  });
  it("n'invente rien sans règle", () =>
    expect(vatFranchiseStatus({ revenueHT: 1, vatRegime: "franchise" }).level).toBe("unknown"));
});

describe("plafond micro", () => {
  it("suit le plafond seulement pour une micro-entreprise", () => {
    expect(
      microCeilingStatus({ revenueHT: 90000, taxRegime: "societe_is", ceiling: micro }).level,
    ).toBe("not_applicable");
    expect(
      microCeilingStatus({ revenueHT: 90000, taxRegime: "micro_acre", ceiling: micro }).level,
    ).toBe("over_ceiling");
    expect(
      microCeilingStatus({ revenueHT: 70000, taxRegime: "micro_classique", ceiling: micro }).level,
    ).toBe("watch");
    expect(
      microCeilingStatus({ revenueHT: 1000, taxRegime: "micro_classique", ceiling: micro }).level,
    ).toBe("ok");
  });
});

describe("pare-feu fiscal (valeurs de l'onglet du Sheet)", () => {
  // Sheet : CA encaissé 29 280, taux combiné 12,7 %, versement libératoire 1,7 %, CFE 1,5 %, matelas 10 000
  const sheet = {
    collectedHT: 29280,
    collectedTTC: 29280 + 2270.74,
    contributionRate: 12.7,
    liberatory: true,
    liberatoryRate: 1.7,
    cfeRate: 1.5,
    safetyCushion: 10000,
    cash: 49091.19,
  };
  it("retrouve les montants du Sheet quand la TVA s'applique", () => {
    const r = computePareFeu({ ...sheet, vatRegime: "reel" });
    const by = Object.fromEntries(r.lines.map((l) => [l.key, l.amount]));
    expect(by["social"]).toBe(3220.8);
    expect(by["liberatory"]).toBe(497.76);
    expect(r.contributions).toBe(3718.56);
    expect(by["vat"]).toBe(2270.74);
    expect(by["cfe"]).toBe(439.2);
    expect(r.totalReserves).toBe(16428.5);
    expect(r.leftToLive).toBe(32662.69);
  });
  it("ne collecte aucune TVA en franchise (contrairement au Sheet)", () => {
    const r = computePareFeu({ ...sheet, vatRegime: "franchise" });
    expect(r.lines.find((l) => l.key === "vat")?.amount).toBe(0);
  });
  it("sans versement libératoire, tout le taux est social", () => {
    const r = computePareFeu({ ...sheet, liberatory: false, vatRegime: "franchise" });
    expect(r.lines.find((l) => l.key === "social")?.amount).toBe(3718.56);
    expect(r.lines.find((l) => l.key === "liberatory")?.amount).toBe(0);
  });
});

describe("total annuel", () => {
  it("additionne les mois", () => {
    const t = sumYear([
      { billedHT: 1.1, collectedHT: 2.2, costs: 3.3, contributions: 0.1, net: 1 },
      { billedHT: 1.1, collectedHT: 2.2, costs: 3.3, contributions: 0.2, net: 2 },
    ]);
    expect(t).toEqual({ billedHT: 2.2, collectedHT: 4.4, costs: 6.6, contributions: 0.3, net: 3 });
  });
});

describe("plafond micro selon l'activité", () => {
  const rule = (key: string, value: number): FiscalRule => ({ key, value, valid_from: "2026-01-01", valid_to: null, label: key, source: "test" });
  const rules = [rule("plafond_micro_services", 83600), rule("plafond_micro_vente", 203100)];
  const base = { taxRegime: "micro_bic", rules, refDate: "2026-12-31" };
  it("services : 83 600 ; vente : 203 100", () => {
    expect(microStatusFor({ ...base, revenueHT: 90000, activity: "services" }).level).toBe("over_ceiling");
    expect(microStatusFor({ ...base, revenueHT: 90000, activity: "vente" }).level).toBe("ok");
    expect(microStatusFor({ ...base, revenueHT: 90000 }).level).toBe("over_ceiling");
  });
  it("mixte : plafond total et part de services estimée", () => {
    expect(microStatusFor({ ...base, revenueHT: 150000, activity: "mixte", servicesShare: 30 }).level).toBe("ok");
    const s = microStatusFor({ ...base, revenueHT: 150000, activity: "mixte", servicesShare: 70 });
    expect(s.level).toBe("over_ceiling");
    expect(s.title).toContain("services");
    expect(microStatusFor({ ...base, revenueHT: 210000, activity: "mixte", servicesShare: 10 }).level).toBe("over_ceiling");
  });
  it("franchise TVA : pas de faux seuil pour la vente", () => {
    expect(vatStatusFor({ revenueHT: 50000, vatRegime: "franchise", activity: "vente", rules, refDate: "2026-12-31" }).level).toBe("unknown");
  });
});
