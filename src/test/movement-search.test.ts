import { describe, expect, it } from "vitest";
import { movementMatches } from "@/lib/movement-search";

describe("recherche de mouvement", () => {
  const f = ["Virement Électricité de France", "2026-03-05", 1234.5, 12];
  it("ignore accents et majuscules, tous les mots doivent correspondre", () => {
    expect(movementMatches(f, "electricite")).toBe(true);
    expect(movementMatches(f, "VIREMENT france")).toBe(true);
    expect(movementMatches(f, "virement edf")).toBe(false);
  });
  it("retrouve un montant sous toutes ses écritures", () => {
    for (const q of ["1234,50", "1234.50", "1 234,50", "1234,5"]) expect(movementMatches(f, q)).toBe(true);
    expect(movementMatches(f, "1234,51")).toBe(false);
  });
  it("retrouve une date au format français ou ISO", () => {
    expect(movementMatches(f, "05/03/2026")).toBe(true);
    expect(movementMatches(f, "2026-03-05")).toBe(true);
  });
  it("recherche vide : tout s'affiche", () => { expect(movementMatches(f, "  ")).toBe(true); });
});
