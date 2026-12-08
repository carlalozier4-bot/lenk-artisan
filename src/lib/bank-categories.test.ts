import { describe, expect, it } from "vitest";
import { postAllowed, postsFor, suggestPost } from "./bank-categories";
import { EXPENSE_POSTS, INCOME_POSTS } from "./account-analysis";

describe("suggestPost", () => {
  it("propose les frais bancaires pour un débit de commission", () => {
    expect(suggestPost("COMMISSION CARTE PRO", -12.5)).toBe("Frais bancaires & financiers");
    expect(suggestPost("Frais tenue de compte", -9)).toBe("Frais bancaires & financiers");
  });
  it("respecte le sens du mouvement", () => {
    expect(suggestPost("Subvention région", 500)).toBe("Subventions & aides");
    expect(suggestPost("Subvention région", -500)).toBeNull();
  });
  it("ne propose rien d'inconnu", () => {
    expect(suggestPost("XYZ 4521", -30)).toBeNull();
  });
  it("toutes les propositions appartiennent aux listes de catégories", () => {
    for (const [l, a] of [["frais", -1], ["dgfip", -1], ["loyer", -1], ["interets crediteurs", 1], ["virement interne", 1]] as const) {
      const p = suggestPost(l, a);
      if (p) expect(postAllowed(p, a)).toBe(true);
    }
  });
  it("postsFor suit le signe", () => {
    expect(postsFor(-1)).toBe(EXPENSE_POSTS);
    expect(postsFor(1)).toBe(INCOME_POSTS);
    expect(postAllowed("Carburant", 10)).toBe(false);
  });
});
