import { describe, expect, it } from "vitest";
import { cleanClientDraft, clientDraftIssues, emptyClientDraft, isSiret, luhn, normalizeEmail, normalizePhone, remainingFree } from "@/lib/voice";

describe("commande vocale : nettoyage des champs dictés", () => {
  it("e-mail dicté", () => {
    expect(normalizeEmail("Jean point Dupont arobase gmail point com")).toBe("jean.dupont@gmail.com");
    expect(normalizeEmail("a.b@c.fr")).toBe("a.b@c.fr");
    expect(normalizeEmail("")).toBe("");
  });
  it("téléphone français", () => {
    expect(normalizePhone("0612345678")).toBe("06 12 34 56 78");
    expect(normalizePhone("+33 6 12 34 56 78")).toBe("06 12 34 56 78");
    expect(normalizePhone("06.12.34.56.78")).toBe("06 12 34 56 78");
    expect(normalizePhone("0612")).toBe("0612");
  });
  it("SIRET : 14 chiffres et clé de Luhn", () => {
    expect(luhn("73282932000074")).toBe(true); // numéro de test dont la clé de Luhn est valide
    expect(isSiret("73282932000074")).toBe(true);
    expect(isSiret("12345678900011")).toBe(false);
    expect(isSiret("1234")).toBe(false);
  });
  it("avertissements, jamais bloquants", () => {
    const d = cleanClientDraft({ ...emptyClientDraft(), name: "Martin", email: "sophie@gmail", phone: "0612" });
    const issues = clientDraftIssues(d);
    expect(issues.join(" ")).toMatch(/e-mail/); expect(issues.join(" ")).toMatch(/téléphone/);
    expect(clientDraftIssues(cleanClientDraft({ ...emptyClientDraft(), name: "M", phone: "0612345678" }))).toEqual([]);
    expect(clientDraftIssues(emptyClientDraft()).join(" ")).toMatch(/Aucune coordonnée/);
  });
  it("commandes restantes = gratuités du mois + crédits", () => {
    expect(remainingFree({ used: 3, allowance: 10, credits: 5 })).toBe(12);
    expect(remainingFree({ used: 12, allowance: 10, credits: 0 })).toBe(0);
  });
});
