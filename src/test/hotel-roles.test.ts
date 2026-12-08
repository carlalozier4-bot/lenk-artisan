import { describe, expect, it } from "vitest";
import { can, roleOfTrade } from "@/lib/hotel-roles";

describe("espaces par rôle", () => {
  it("la mission détermine l'espace", () => {
    expect(roleOfTrade("Ménage")).toBe("menage");
    expect(roleOfTrade("Maintenance & bricolage")).toBe("maintenance");
    expect(roleOfTrade("Accueil & conciergerie")).toBe("accueil");
    expect(roleOfTrade("Autre")).toBe("menage");
    expect(roleOfTrade(null)).toBe("tout");
  });
  it("le ménage ne voit ni arrivées ni noms de voyageurs", () => {
    expect(can("menage", "arrivals")).toBe(false);
    expect(can("menage", "guestNames")).toBe(false);
    expect(can("menage", "tasks")).toBe(true);
  });
  it("seule la maintenance traite les pannes", () => {
    expect(can("maintenance", "fixIssues")).toBe(true);
    expect(can("accueil", "fixIssues")).toBe(false);
    expect(can("menage", "fixIssues")).toBe(false);
  });
});
