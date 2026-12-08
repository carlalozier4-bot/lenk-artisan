import { describe, expect, it } from "vitest";
import { INVITATION_ERRORS, isEmployeePermission } from "@/lib/team";

describe("droits des salariés", () => {
  it("n'autorise que le pointage et le journal de chantier", () => {
    expect(isEmployeePermission("timesheets")).toBe(true);
    expect(isEmployeePermission("site_logs")).toBe(true);
    for (const p of ["invoices", "company", "employees", "projects", "clients", "", null, undefined]) expect(isEmployeePermission(p)).toBe(false);
  });
  it("a un message pour chaque refus d'invitation", () => {
    for (const r of ["invalide", "deja_utilisee", "expiree", "compte_dirigeant", "deja_membre", "compagnon_deja_lie"]) expect(INVITATION_ERRORS[r]).toBeTruthy();
  });
});
