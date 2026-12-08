import { describe, expect, it } from "vitest";
import { offlineTimeError, OFFLINE_MAX_AGE_MS } from "@/lib/punch";
import { isNetworkError, pendingState, withPending, type QueuedPunch } from "@/lib/punch-queue";

const now = new Date("2026-11-17T10:00:00Z");
describe("pointage hors ligne", () => {
  it("accepte une heure récente, refuse le futur et le trop ancien", () => {
    expect(offlineTimeError(new Date("2026-11-17T07:00:00Z"), now)).toBeNull();
    expect(offlineTimeError(new Date("2026-11-17T10:01:00Z"), now)).toBeNull();
    expect(offlineTimeError(new Date("2026-11-17T10:05:00Z"), now)).toMatch(/en avance/);
    expect(offlineTimeError(new Date(now.getTime() - OFFLINE_MAX_AGE_MS - 1000), now)).toMatch(/trop ancien/);
    expect(offlineTimeError(new Date("nope"), now)).toMatch(/invalide/);
  });
  it("enchaîne les pointages en attente avec ceux du serveur", () => {
    const q: QueuedPunch[] = [{ id: "a", kind: "pause_debut", projectId: null, at: "2026-11-17T11:00:00Z" }];
    const server = [{ kind: "arrivee" as const, at: "2026-11-17T07:00:00Z" }];
    expect(pendingState(server, q, "2026-11-17")).toMatchObject({ state: "en_pause", allowed: ["pause_fin"] });
    expect(withPending(server, q, "2026-11-17")).toHaveLength(2);
    expect(withPending(server, q, "2026-11-18")).toHaveLength(1);
  });
  it("hors ligne, on peut enchaîner arrivée puis départ sans réseau", () => {
    const q: QueuedPunch[] = [{ id: "a", kind: "arrivee", projectId: "p", at: "2026-11-17T07:00:00Z" }, { id: "b", kind: "depart", projectId: null, at: "2026-11-17T15:00:00Z" }];
    expect(pendingState([], q, "2026-11-17").state).toBe("parti");
  });
  it("reconnaît une erreur réseau mais pas un refus métier", () => {
    expect(isNetworkError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkError(new Error("Votre journée est déjà terminée."))).toBe(false);
  });
});
