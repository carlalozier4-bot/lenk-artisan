import { describe, expect, it } from "vitest";
import { complianceIssues, fieldsFor, normalizeWorker } from "@/lib/external";

describe("fiche sous-traitant / extra", () => {
  it("les extras n'ont pas les champs de société, les sous-traitants pas ceux de personne", () => {
    const keys = (k: "sous_traitant" | "extra") => fieldsFor(k).flatMap((s) => s.fields.map((f) => f.key));
    expect(keys("sous_traitant")).toContain("decennale_expires");
    expect(keys("sous_traitant")).not.toContain("birth_date");
    expect(keys("extra")).toContain("birth_date");
    expect(keys("extra")).not.toContain("decennale_policy");
  });
  it("valide et normalise", () => {
    const r = normalizeWorker("sous_traitant", { display_name: " Élec Loire ", siret: "123 456 789 00012", iban: "fr76 3000 6000 0112 3456 7890 189", rate_ht: "45,5", payment_terms_days: "30" });
    expect(r["display_name"]).toBe("Élec Loire");
    expect(r["siret"]).toBe("12345678900012");
    expect(r["iban"]).toBe("FR7630006000011234567890189");
    expect(r["rate_ht"]).toBe(45.5);
    expect(r["decennale_expires"]).toBeNull();
    expect(r["pay_mode"]).toBe("hourly");
  });
  it("refuse les saisies invalides", () => {
    expect(() => normalizeWorker("extra", { display_name: "" })).toThrow("obligatoire");
    expect(() => normalizeWorker("sous_traitant", { display_name: "X", siret: "123" })).toThrow("SIRET");
    expect(() => normalizeWorker("sous_traitant", { display_name: "X", email: "pas un mail" })).toThrow("E-mail");
    expect(() => normalizeWorker("sous_traitant", { display_name: "X", iban: "12" })).toThrow("IBAN");
    expect(() => normalizeWorker("sous_traitant", { display_name: "X", rate_ht: "-3" })).toThrow("nombre");
    expect(() => normalizeWorker("sous_traitant", { display_name: "X", payment_terms_days: "400" })).toThrow("Délai");
    expect(() => normalizeWorker("sous_traitant", { display_name: "X", mission_start: "2026-05-02", mission_end: "2026-05-01" })).toThrow("précède");
    expect(() => normalizeWorker("extra", { display_name: "X", birth_date: "demain" })).toThrow();
  });
  it("ignore les champs d'un autre type", () => {
    expect(normalizeWorker("extra", { display_name: "Paul", decennale_policy: "ABC" })).not.toHaveProperty("decennale_policy");
  });
  it("signale pièces périmées, proches et manquantes", () => {
    const issues = complianceIssues("sous_traitant", { urssaf_vigilance_expires: "2026-11-01", decennale_expires: "2026-11-20", rc_expires: "2027-06-01" }, "2026-11-14");
    expect(issues).toEqual([{ label: "Attestation de vigilance URSSAF périmée", level: "expired" }, { label: "Assurance décennale expire dans 6 j", level: "soon" }]);
    expect(complianceIssues("sous_traitant", {}, "2026-11-14").map((i) => i.level)).toEqual(["missing", "missing"]);
    expect(complianceIssues("extra", {}, "2026-11-14")).toEqual([]);
  });
});
