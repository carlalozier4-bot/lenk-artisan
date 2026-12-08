import { describe, expect, it } from "vitest";
import { normalizeTrades, ouvrageCorps, stockTrades, showsAll, ALL_TRADES } from "./trades";
import { rulesFor, risksFor } from "./trade-rules";
import { activityComplete } from "./company-status";

describe("métiers", () => {
  it("valide les choix reçus", () => {
    expect(normalizeTrades([])).toBeNull();
    expect(normalizeTrades(["inconnu"])).toBeNull();
    expect(normalizeTrades(["bougies", "tous"])).toEqual([ALL_TRADES]);
    expect(normalizeTrades(["bougies", "bougies"])).toEqual(["bougies"]);
    expect(normalizeTrades(["plomberie"])).toBeNull(); // LENK OS : les métiers du BTP ne sont pas acceptés
  });
  it("filtre ouvrages et stock, sans filtre pour toutes activités", () => {
    expect(ouvrageCorps(["tous"])).toBeNull();
    expect(ouvrageCorps(null)).toBeNull();
    const o = ouvrageCorps(["bougies"])!;
    expect(o.has("Divers & forfaits") && !o.has("Plomberie & sanitaire")).toBe(true);
    expect(ouvrageCorps(["negoce_vo"], ["Menuiserie"])!.has("Menuiserie")).toBe(true);
    expect(stockTrades(["bougies"])!.has("Quincaillerie")).toBe(true);
    expect(showsAll([])).toBe(true);
  });
  it("rappels et risques par activité", () => {
    const ids = rulesFor(["bougies"]).map((r) => r.id);
    expect(ids).toContain("declaration");
    expect(ids).toContain("clp");
    expect(ids).not.toContain("cosmetiques");
    expect(rulesFor(["tous"]).length).toBeGreaterThan(rulesFor(["bougies"]).length);
    expect(risksFor(["bougies"]).some((r) => r.name.startsWith("Incendie"))).toBe(true);
    expect(risksFor(["bijoux"]).some((r) => r.name.startsWith("Incendie"))).toBe(false);
  });
  it("micro : la nature de l'activité est obligatoire", () => {
    const base = { legal_form: "EI", trade_keys: ["plomberie"], trades_confirmed_at: "2026-01-01", has_employees: false, tax_regime: "micro_bic" };
    expect(activityComplete(base)).toBe(false);
    expect(activityComplete({ ...base, micro_activity: "services" })).toBe(true);
  });
  it("l'activité est complète seulement avec métiers confirmés (+ dirigeant pour une société)", () => {
    expect(activityComplete({ legal_form: "EI", trade_keys: [], trades_confirmed_at: null })).toBe(false);
    expect(activityComplete({ legal_form: "EI", trade_keys: ["plomberie"], trades_confirmed_at: "2026-01-01", has_employees: false })).toBe(true);
    expect(activityComplete({ legal_form: "EI", trade_keys: ["plomberie"], trades_confirmed_at: "2026-01-01", has_employees: null })).toBe(false);
    expect(activityComplete({ legal_form: "SAS", trade_keys: ["plomberie"], trades_confirmed_at: "2026-01-01", has_employees: true })).toBe(false);
  });
});
