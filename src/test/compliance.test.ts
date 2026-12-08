import { describe, expect, it } from "vitest";
import { complianceSummary, validity } from "@/lib/compliance";
const today = "2026-11-13";
describe("conformité BTP", () => {
  it("compte valides, expirés et à renouveler", () => {
    expect(validity([{ due_date: "2026-01-01" }, { due_date: "2026-12-01" }, { due_date: "2027-12-01" }, {}], today)).toEqual({ total: 4, valid: 3, expired: 1, soon: 1 });
  });
  it("ne met aucun voyant vert sans saisie", () => {
    const s = complianceSummary({ safety: [], waste: [], today });
    expect(s.items.every((i) => i.level === "empty")).toBe(true);
    expect(s.level).toBe("empty");
  });
  it("signale un expiré, un DUERP ancien et des déchets à suivre", () => {
    const s = complianceSummary({
      today,
      safety: [{ category: "Habilitation", due_date: "2026-01-01" }, { category: "VGP", due_date: "2027-05-01" }, { category: "Risque DUERP", entry_date: "2025-01-01" }],
      waste: [{ status: "À suivre" }, { status: "Traité" }],
    });
    const by = Object.fromEntries(s.items.map((i) => [i.key, i]));
    expect(by["habilitations"]!.level).toBe("bad");
    expect(by["vgp"]!.level).toBe("ok");
    expect(by["duerp"]!.level).toBe("bad");
    expect(by["waste"]!.level).toBe("watch");
    expect(s.level).toBe("bad");
  });
  it("tout est ok quand tout est à jour", () => {
    const s = complianceSummary({ today, safety: [{ category: "Habilitation", due_date: "2027-09-01" }, { category: "VGP" }, { category: "Risque DUERP", entry_date: "2026-06-01" }], waste: [{ status: "Traité" }] });
    expect(s.level).toBe("ok");
  });
});
