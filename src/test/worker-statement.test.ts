import { describe, expect, it } from "vitest";
import { computeStatement, type StatementInput } from "@/lib/worker-statement";

const base = (over: Partial<StatementInput["worker"]> = {}, days = [{ day: "2026-10-05", minutes: 480, project: "A" }, { day: "2026-10-06", minutes: 450, project: "B" }]): StatementInput => ({ period: "2026-10", company: "T", worker: { name: "Paul", kind: "sous_traitant", siret: "", payMode: "hourly", rateHt: 40, ...over }, days, daysToControl: 0 });

describe("décompte sous-traitant", () => {
  it("à l'heure : heures nettes × tarif, par chantier", () => {
    const s = computeStatement(base());
    expect(s.hours).toBe(15.5); expect(s.days).toBe(2); expect(s.amountHt).toBe(620);
    expect(s.byProject).toEqual([{ project: "A", hours: 8, days: 1, amountHt: 320 }, { project: "B", hours: 7.5, days: 1, amountHt: 300 }]);
  });
  it("à la journée : jours contrôlés × tarif", () => { expect(computeStatement(base({ payMode: "daily", rateHt: 300 })).amountHt).toBe(600); });
  it("forfait : le forfait de la fiche, seulement s'il y a eu des journées", () => {
    expect(computeStatement(base({ payMode: "fixed", rateHt: 1500 })).amountHt).toBe(1500);
    expect(computeStatement(base({ payMode: "fixed", rateHt: 1500 }, [])).amountHt).toBe(0);
  });
  it("signale le tarif manquant et les journées non contrôlées", () => {
    const s = computeStatement({ ...base({ rateHt: null }), daysToControl: 2 });
    expect(s.warnings.join(" ")).toMatch(/Tarif HT non renseigné/); expect(s.warnings.join(" ")).toMatch(/2 journée/); expect(s.amountHt).toBe(0);
  });
});
