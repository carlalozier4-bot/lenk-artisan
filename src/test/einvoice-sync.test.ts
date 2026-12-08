import { describe, expect, it } from "vitest";
import { alertFor, isWatched } from "@/lib/einvoice-sync";
describe("suivi des statuts de facture électronique", () => {
  it("surveille les états en cours, pas les états terminaux", () => {
    for (const s of ["new", "pending", "sent", "registered", "accepted"]) expect(isWatched(s)).toBe(true);
    for (const s of ["paid", "closed", "refused", "error"]) expect(isWatched(s)).toBe(false);
  });
  it("alerte sur refus et erreur seulement, avec le motif de la plateforme", () => {
    expect(alertFor("refused", "F-1")?.title).toContain("F-1"); expect(alertFor("refused", "F-1")?.level).toBe("refused");
    expect(alertFor("error", "F-2", "PEPPOL_NO_RECEIVER")?.message).toContain("PEPPOL_NO_RECEIVER");
    expect(alertFor("sent", "F-3")).toBeNull(); expect(alertFor("paid", "F-3")).toBeNull();
  });
});
