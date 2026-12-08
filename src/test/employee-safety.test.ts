import { describe, expect, it } from "vitest";
import { alertStep, safetyAlertsDue, checkState, daysLeft, safetyItemSchema, safetyRows, type SafetyItem } from "@/lib/employee-safety";

const base = { companyId: crypto.randomUUID(), employeeId: crypto.randomUUID() };
describe("suivi sécurité salarié", () => {
  it("calcule les jours restants et le statut du contrôle", () => {
    expect(daysLeft("2026-12-15", "2026-11-15")).toBe(30);
    expect(checkState("2026-12-15", "2026-11-15")).toMatchObject({ state: "bientot", days: 30 });
    expect(checkState("2027-06-01", "2026-11-15").state).toBe("ok");
    expect(checkState("2026-11-10", "2026-11-15")).toMatchObject({ state: "depasse", days: -5 });
    expect(checkState(null, "2026-11-15").state).toBe("a_planifier");
  });
  it("exige une habilitation ou un EPI, et la norme CE d'un EPI", () => {
    expect(safetyItemSchema.safeParse({ ...base }).success).toBe(false);
    expect(safetyItemSchema.safeParse({ ...base, epiName: "Casque" }).success).toBe(false);
    expect(safetyItemSchema.safeParse({ ...base, epiName: "Casque", ceStandard: "EN 397" }).success).toBe(true);
    expect(safetyItemSchema.safeParse({ ...base, habilitationTitle: "CACES R482 B1" }).success).toBe(true);
  });
  it("refuse une prochaine vérification antérieure à la dernière", () => {
    expect(safetyItemSchema.safeParse({ ...base, epiName: "Harnais", ceStandard: "EN 361", epiLastCheckOn: "2026-06-01", epiNextCheckOn: "2026-01-01" }).success).toBe(false);
  });
  it("donne une ligne vide au salarié sans suivi et ignore les partis", () => {
    const item = { id: "i", company_id: "c", employee_id: "e1", habilitation_title: "SST", habilitation_expires_on: "2026-11-01", epi_name: "Harnais", ce_standard: "EN 361", epi_assigned_on: null, epi_last_check_on: null, epi_next_check_on: "2027-03-01", signed_on: null, notes: "" } as SafetyItem;
    const rows = safetyRows([{ id: "e1", name: "Julie DUPONT", job_title: "Maçon" }, { id: "e2", name: "Paul" }, { id: "e3", name: "Parti", employment_status: "parti" }], [item], "2026-11-15");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.title?.state).toBe("depasse");
    expect(rows[0]?.vgp?.state).toBe("ok");
    expect(rows[0]?.trade).toBe("Maçon");
    expect(rows[1]?.item).toBeNull();
  });
});

describe("alertes d'échéance", () => {
  it("détermine le palier", () => {
    expect(alertStep("2026-11-10", "2026-11-15")).toBe("depasse");
    expect(alertStep("2026-11-20", "2026-11-15")).toBe("j7");
    expect(alertStep("2026-12-10", "2026-11-15")).toBe("j30");
    expect(alertStep("2027-03-01", "2026-11-15")).toBeNull();
    expect(alertStep(null, "2026-11-15")).toBeNull();
  });
  it("ne signale que les salariés en poste et marque l'échéance dans le niveau", () => {
    const emps = [{ id: "e1", name: "Julie DUPONT", next_medical_visit: "2026-11-18" }, { id: "e2", name: "Parti X", employment_status: "parti", next_medical_visit: "2026-11-18" }];
    const items = [{ id: "i1", employee_id: "e1", epi_name: "Harnais", epi_next_check_on: "2026-11-01", habilitation_title: "CACES R482", habilitation_expires_on: "2027-05-01" }, { id: "i2", employee_id: "e2", epi_name: "Casque", epi_next_check_on: "2026-11-01" }] as unknown as SafetyItem[];
    const docs = [{ id: "d1", employee_id: "e1", title: "Avis d'aptitude", valid_until: "2026-12-01" }];
    const a = safetyAlertsDue(emps, items, docs, "2026-11-15");
    expect(a.map((x) => x.kind).sort()).toEqual(["securite_document", "securite_vgp", "securite_visite_medicale"]);
    expect(a.find((x) => x.kind === "securite_vgp")?.level).toBe("depasse:2026-11-01");
    expect(a.some((x) => x.title.includes("Parti X"))).toBe(false);
  });
});
