import { describe, expect, it } from "vitest";
import { employeeAlerts, employeeFileSchema, fullName, maskSsn, ssnError } from "@/lib/employee";

const base = { companyId: "754e2de8-78cf-4a2f-8f49-53f085800bc7", firstName: "Karim", lastName: "benali" };

describe("numéro de sécurité sociale", () => {
  // Numéro d'exemple public : 1 55 05 78 001 084 + clé 14 (clé = 97 - (1550578001084 mod 97)).
  const body = "1550578001084";
  const key = String(97 - Number(BigInt(body) % 97n)).padStart(2, "0");
  it("accepte un numéro dont la clé est correcte, avec ou sans espaces", () => {
    expect(ssnError(body + key)).toBeNull();
    expect(ssnError(`1 55 05 78 001 084 ${key}`)).toBeNull();
  });
  it("refuse une clé fausse ou un mauvais format", () => {
    expect(ssnError(body + (key === "01" ? "02" : "01"))).toMatch(/Clé/);
    expect(ssnError("12345")).toMatch(/invalide/);
    expect(ssnError("9550578001084" + key)).toMatch(/invalide/);
  });
  it("accepte le champ vide (facultatif)", () => expect(ssnError("")).toBeNull());
  it("gère la Corse (2A/2B)", () => {
    const b = "1550520001084".replace("1550520001084", "15505" + "2A" + "001084");
    const k = String(97 - Number(BigInt(b.replace("2A", "19")) % 97n)).padStart(2, "0");
    expect(ssnError(b + k)).toBeNull();
  });
  it("masque tout sauf la clé", () => expect(maskSsn(body + key)).toMatch(/^•{13}\d{2}$/));
});

describe("fiche salarié", () => {
  it("met le nom en majuscules", () => expect(fullName(" Karim ", "benali")).toBe("Karim BENALI"));
  it("exige nom et prénom", () => {
    expect(employeeFileSchema.safeParse({ ...base, firstName: "" }).success).toBe(false);
    expect(employeeFileSchema.safeParse(base).success).toBe(true);
  });
  it("exige une date de fin pour un CDD", () => {
    expect(employeeFileSchema.safeParse({ ...base, contractType: "CDD" }).success).toBe(false);
    expect(employeeFileSchema.safeParse({ ...base, contractType: "CDD", hireDate: "2026-01-05", contractEndDate: "2026-06-30" }).success).toBe(true);
  });
  it("refuse une fin ou un départ avant l'embauche", () => {
    expect(employeeFileSchema.safeParse({ ...base, hireDate: "2026-05-01", contractEndDate: "2026-04-01" }).success).toBe(false);
    expect(employeeFileSchema.safeParse({ ...base, hireDate: "2026-05-01", employmentStatus: "parti", departureDate: "2026-04-01" }).success).toBe(false);
  });
  it("exige la date de départ d'un salarié parti", () => expect(employeeFileSchema.safeParse({ ...base, employmentStatus: "parti" }).success).toBe(false));
  it("transforme les dates vides en null", () => {
    const r = employeeFileSchema.parse({ ...base, hireDate: "" });
    expect(r.hireDate).toBeNull();
  });
});

describe("alertes", () => {
  const today = "2026-11-14";
  it("signale une visite médicale dépassée ou proche (60 jours)", () => {
    expect(employeeAlerts({ next_medical_visit: "2026-10-01" }, today)[0]).toMatchObject({ kind: "visite_medicale", overdue: true });
    expect(employeeAlerts({ next_medical_visit: "2027-01-10" }, today)[0]).toMatchObject({ overdue: false });
    expect(employeeAlerts({ next_medical_visit: "2027-03-01" }, today)).toHaveLength(0);
  });
  it("signale la fin d'un CDD seulement pour un CDD", () => {
    expect(employeeAlerts({ contract_type: "CDD", contract_end_date: "2026-11-30" }, today)[0]?.kind).toBe("fin_cdd");
    expect(employeeAlerts({ contract_type: "CDI", contract_end_date: "2026-11-30" }, today)).toHaveLength(0);
  });
  it("signale la fin de période d'essai à 15 jours", () => {
    expect(employeeAlerts({ trial_end_date: "2026-11-25" }, today)[0]?.kind).toBe("fin_essai");
    expect(employeeAlerts({ trial_end_date: "2026-12-25" }, today)).toHaveLength(0);
  });
  it("ne signale rien pour un salarié parti", () => expect(employeeAlerts({ employment_status: "parti", next_medical_visit: "2026-01-01" }, today)).toHaveLength(0));
});
