import { describe, expect, it } from "vitest";
import {
  nextPaidUntil,
  ownerAccessOpen,
  ownerProfilesMonthlyCents,
  ownerYearlyFeeCents,
} from "../lib/owner-pricing";

describe("tarification espace propriétaire", () => {
  it("coût mensuel dégressif par tranche", () => {
    expect(ownerProfilesMonthlyCents(0)).toBe(0);
    expect(ownerProfilesMonthlyCents(10)).toBe(1500);
    expect(ownerProfilesMonthlyCents(50)).toBe(7500);
    expect(ownerProfilesMonthlyCents(60)).toBe(7500 + 1000);
    expect(ownerProfilesMonthlyCents(250)).toBe(7500 + 15000 + 3500);
  });
  it("accès : fermé tant que non payé, ouvert si gratuit ou période en cours", () => {
    const now = Date.parse("2026-11-20T12:00:00Z");
    expect(ownerAccessOpen(4900, null, now)).toBe(false);
    expect(ownerAccessOpen(4900, "2026-11-19T00:00:00Z", now)).toBe(false);
    expect(ownerAccessOpen(4900, "2027-01-01T00:00:00Z", now)).toBe(true);
    expect(ownerAccessOpen(0, null, now)).toBe(true);
  });
  it("renouvellement : un an, cumulé si encore en cours", () => {
    const now = Date.parse("2026-11-20T12:00:00Z");
    expect(nextPaidUntil(null, now).slice(0, 10)).toBe("2027-11-20");
    expect(nextPaidUntil("2027-03-01T00:00:00Z", now).slice(0, 10)).toBe("2028-03-01");
    expect(nextPaidUntil("2026-01-01T00:00:00Z", now).slice(0, 10)).toBe("2027-11-20");
  });
  it("part prélevée sur chaque paiement : 12 mois de la tranche, plafonnée à la moitié du prix", () => {
    expect(ownerYearlyFeeCents(0, 4900)).toBe(1800);
    expect(ownerYearlyFeeCents(49, 4900)).toBe(1800);
    expect(ownerYearlyFeeCents(50, 4900)).toBe(1200);
    expect(ownerYearlyFeeCents(200, 4900)).toBe(840);
    expect(ownerYearlyFeeCents(0, 1000)).toBe(500);
  });
});
