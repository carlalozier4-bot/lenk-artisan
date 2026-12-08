import { describe, expect, it } from "vitest";
import { buildPhotoDigest } from "@/lib/photo-digest";
describe("récapitulatif photos", () => {
  it("rien à envoyer sans nouvelle photo", () => { expect(buildPhotoDigest("Entreprise", "Mme Martin", [{ name: "Salle de bain", photos: 0 }])).toBeNull(); });
  it("un seul e-mail, chantiers listés avec pluriels", () => {
    const m = buildPhotoDigest("Entreprise", "Mme Martin", [{ name: "Salle de bain", photos: 3 }, { name: "Cuisine", photos: 1 }]);
    expect(m?.subject).toBe("Entreprise : 4 nouvelles photos de votre chantier");
    expect(m?.text).toContain("- Salle de bain : 3 nouvelles photos");
    expect(m?.text).toContain("- Cuisine : 1 nouvelle photo");
  });
});
describe("raccourci vers l'espace client", () => {
  it("reprend le lien dans l'e-mail", () => {
    expect(buildPhotoDigest("Entreprise", "Mme Martin", [{ name: "Cuisine", photos: 2 }], "https://exemple.fr/client-portal")?.text).toContain("Voir mes photos : https://exemple.fr/client-portal");
  });
});

import { applyVipLock } from "@/lib/client-portal";
describe("option VIP payante", () => {
  const item = { project: { progress: 40, status: "En cours" }, photos: [1, 2] };
  it("masque avancement et photos tant que l'option n'est pas réglée", () => {
    const r = applyVipLock(item, { required: true, paidAt: null, url: "https://pay.exemple.fr/x" });
    expect(r.photos).toEqual([]); expect(r.project.progress).toBe(0); expect(r.vip).toEqual({ locked: true, paymentUrl: "https://pay.exemple.fr/x" });
  });
  it("laisse tout visible une fois payée ou si l'option n'est pas exigée", () => {
    expect(applyVipLock(item, { required: true, paidAt: "2026-11-16", url: "" }).photos).toHaveLength(2);
    expect(applyVipLock(item, { required: false, paidAt: null, url: "" }).vip.locked).toBe(false);
    expect(applyVipLock(item, undefined).photos).toHaveLength(2);
  });
});
