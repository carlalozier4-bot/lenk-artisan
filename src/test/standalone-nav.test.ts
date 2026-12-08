import { describe, expect, it } from "vitest";
import { homeFor } from "@/components/app/StandaloneNav";
describe("navigation de l'application installée", () => {
  it("l'accueil dépend de l'espace", () => {
    expect(homeFor("/mon-espace")).toBe("/mon-espace");
    expect(homeFor("/client-portal")).toBe("/client-portal");
    expect(homeFor("/auth")).toBe("/");
    expect(homeFor("/devis")).toBe("/");
  });
});
