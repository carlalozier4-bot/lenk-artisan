import { describe, expect, it } from "vitest";
import { statusError, taxRegimesFor, statusConfirmed } from "@/lib/company-status";

describe("statut obligatoire", () => {
  const ok = { legal_form: "SARL", tax_regime: "societe_is", tva_regime: "reel", tva_periodicity: "mensuelle" };
  it("accepte un statut complet et cohérent", () => { expect(statusError(ok)).toBeNull(); expect(statusError({ ...ok, tva_regime: "franchise", tva_periodicity: null })).toBeNull(); });
  it("refuse l'absence de choix (aucune valeur par défaut)", () => {
    expect(statusError({ ...ok, legal_form: "" })).toMatch(/statut juridique/);
    expect(statusError({ ...ok, tva_regime: "" })).toMatch(/franchise/);
    expect(statusError({ ...ok, tva_periodicity: null })).toMatch(/périodicité/);
  });
  it("refuse un régime fiscal incohérent avec la forme", () => {
    expect(statusError({ ...ok, tax_regime: "micro_acre" })).toMatch(/ne correspond pas/);
    expect(statusError({ ...ok, legal_form: "Micro-entreprise", tax_regime: "societe_is" })).toMatch(/ne correspond pas/);
    expect(taxRegimesFor("Micro-entreprise").map((r) => r.value)).toEqual(["micro_acre", "micro_classique"]);
  });
  it("le statut n'est confirmé qu'avec une date", () => { expect(statusConfirmed({ status_confirmed_at: null })).toBe(false); expect(statusConfirmed({ status_confirmed_at: "2026-11-16" })).toBe(true); });
});
