import { describe, expect, it } from "vitest";
import { canSee, decide, type Actor, type Step } from "@/lib/validation";

const julie: Actor = { userId: "julie", isOwner: false, isFinal: false, isManager: true };
const drh: Actor = { userId: "drh", isOwner: false, isFinal: true, isManager: false };
const dg: Actor = { userId: "dg", isOwner: true, isFinal: false, isManager: false };
const step = (o: Partial<Step> = {}): Step => ({ status: "pending_manager", reviewer_user_id: "julie", proposed_by: "paul", first_by: null, ...o });

describe("circuit de validation", () => {
  it("le responsable ne voit que les demandes de son équipe", () => {
    expect(canSee(julie, step())).toBe(true);
    expect(canSee(julie, step({ reviewer_user_id: "autre" }))).toBe(false);
    expect(canSee(julie, step({ status: "pending_final" }))).toBe(false);
  });
  it("la direction voit les demandes transmises, le DRH aussi", () => {
    expect(canSee(dg, step({ status: "pending_final" }))).toBe(true);
    expect(canSee(drh, step({ status: "pending_final" }))).toBe(true);
    expect(canSee(drh, step())).toBe(false);
  });
  it("la validation du responsable transmet à la direction", () => {
    expect(decide(julie, step(), true, "")).toBe("forward");
  });
  it("la direction approuve la demande transmise, ou refuse avec motif", () => {
    const s = step({ status: "pending_final", first_by: "julie" });
    expect(decide(dg, s, true, "")).toBe("approve");
    expect(decide(drh, s, true, "ok")).toBe("approve");
    expect(decide(dg, s, false, "trop cher")).toBe("reject");
    expect(() => decide(dg, s, false, "")).toThrow("motif");
  });
  it("le dirigeant peut valider ce qu'il a lui-même dicté (relecture), pas une demande manuelle de sa main", () => {
    expect(decide(dg, step({ status: "pending_final", proposed_by: "dg", source: "voice" }), true, "")).toBe("approve");
    expect(() => decide(julie, step({ status: "pending_final", proposed_by: "julie", source: "voice" }), true, "")).toThrow();
  });
  it("personne ne valide sa propre demande, même avec tous les droits", () => {
    expect(() => decide(julie, step({ proposed_by: "julie" }), true, "")).toThrow("propre demande");
    expect(() => decide(dg, step({ status: "pending_final", proposed_by: "dg" }), true, "")).toThrow("propre demande");
  });
  it("un responsable qui est aussi valideur final ne peut pas approuver ce qu'il a transmis", () => {
    const both: Actor = { userId: "julie", isOwner: false, isFinal: true, isManager: true };
    expect(() => decide(both, step({ status: "pending_final", first_by: "julie" }), true, "")).toThrow("direction");
  });
  it("le dirigeant peut trancher directement une demande restée chez un responsable", () => {
    expect(decide(dg, step(), true, "")).toBe("approve");
  });
  it("un salarié sans rôle ne peut rien décider", () => {
    const nobody: Actor = { userId: "x", isOwner: false, isFinal: false, isManager: false };
    expect(() => decide(nobody, step({ status: "pending_final" }), true, "")).toThrow("ressort");
  });
});
