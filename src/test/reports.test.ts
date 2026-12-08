import { describe, expect, it } from "vitest";
import { assertCanDecide, canSeeReport, cleanReportText, reportDateError, type ReportActor } from "@/lib/reports";

const owner: ReportActor = { userId: "dg", isOwner: true, isFinal: false, isManager: false };
const drh: ReportActor = { userId: "drh", isOwner: false, isFinal: true, isManager: false };
const julie: ReportActor = { userId: "julie", isOwner: false, isFinal: false, isManager: true };
const r = (o: Partial<{ status: string; reviewer_user_id: string | null; author_user_id: string }> = {}) => ({ status: "pending", reviewer_user_id: null as string | null, author_user_id: "paul", ...o });

describe("comptes rendus : droits", () => {
  it("le dirigeant et la direction/RH voient tout, le responsable seulement son équipe", () => {
    expect(canSeeReport(owner, r())).toBe(true);
    expect(canSeeReport(drh, r({ reviewer_user_id: "julie" }))).toBe(true);
    expect(canSeeReport(julie, r({ reviewer_user_id: "julie" }))).toBe(true);
    expect(canSeeReport(julie, r())).toBe(false);
    expect(canSeeReport(julie, r({ reviewer_user_id: "autre" }))).toBe(false);
  });
  it("décision : un seul niveau, le responsable désigné ou la direction", () => {
    expect(() => assertCanDecide(julie, r({ reviewer_user_id: "julie" }), true, "")).not.toThrow();
    expect(() => assertCanDecide(owner, r({ reviewer_user_id: "julie" }), true, "")).not.toThrow();
    expect(() => assertCanDecide(julie, r(), true, "")).toThrow("ressort");
  });
  it("refus : motif obligatoire ; déjà traité : refusé", () => {
    expect(() => assertCanDecide(owner, r(), false, "")).toThrow("motif");
    expect(() => assertCanDecide(owner, r(), false, "pas clair")).not.toThrow();
    expect(() => assertCanDecide(owner, r({ status: "approved" }), true, "")).toThrow("déjà été traité");
  });
  it("personne ne valide son propre compte rendu, sauf le dirigeant (sa relecture vaut validation)", () => {
    expect(() => assertCanDecide(drh, r({ author_user_id: "drh" }), true, "")).toThrow("propre");
    expect(() => assertCanDecide(julie, r({ author_user_id: "julie", reviewer_user_id: "julie" }), true, "")).toThrow("propre");
    expect(() => assertCanDecide(owner, r({ author_user_id: "dg" }), true, "")).not.toThrow();
  });
});
describe("comptes rendus : texte et date", () => {
  it("nettoie le texte", () => {
    expect(cleanReportText("  Bonjour  \r\n\r\n\r\n\r\nSuite   \n ")).toBe("Bonjour\n\nSuite");
    expect(cleanReportText("a".repeat(7000)).length).toBe(6000);
  });
  it("date : aujourd'hui à 7 jours en arrière, jamais le futur", () => {
    expect(reportDateError("2026-11-17", "2026-11-17")).toBeNull();
    expect(reportDateError("2026-11-10", "2026-11-17")).toBeNull();
    expect(reportDateError("2026-11-09", "2026-11-17")).toMatch(/7 derniers jours/);
    expect(reportDateError("2026-11-18", "2026-11-17")).toMatch(/futur/);
  });
});
