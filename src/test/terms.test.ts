import { describe, expect, it } from "vitest";
import { TERMS_SOURCES, TERMS_VERSION, TERMS_EDITOR } from "@/lib/terms";

describe("CGU", () => {
  it("a une version non vide et des sources d'acceptation connues", () => {
    expect(TERMS_VERSION.length).toBeGreaterThan(3);
    expect(TERMS_SOURCES).toEqual(["inscription", "connexion"]);
  });
  it("le délai de suppression est un nombre de jours positif", () => {
    expect(TERMS_EDITOR.deletionDays).toBeGreaterThan(0);
  });
});
