import { describe, expect, it } from "vitest";
import { suggestMatches, verifyAiSuggestion, type ROpen, type RTx } from "@/lib/reconcile";

const inv = (id: string, ref: string, party: string, remaining: number, date = "2026-10-01"): ROpen => ({ id, kind: "invoice", ref, party, label: ref, date, remaining });
const exp = (id: string, party: string, remaining: number, date = "2026-10-01"): ROpen => ({ id, kind: "expense", ref: party, party, label: party, date, remaining });
const tx = (id: string, amount: number, label: string, date = "2026-10-15"): RTx => ({ id, amount, label, date });

describe("rapprochement bancaire", () => {
  it("montant identique + numéro de facture dans le libellé : sûr", () => {
    const s = suggestMatches([tx("t1", 1200, "VIR DUVAL BATIMENT F-2026-0012")], [inv("i1", "F-2026-0012", "Duval Bâtiment", 1200), inv("i2", "F-2026-0013", "Autre client", 800)]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ targetId: "i1", kind: "invoice", sure: true, source: "regles" });
  });
  it("montant identique + nom seulement : proposé mais pas d'office", () => {
    const s = suggestMatches([tx("t1", 1200, "VIR DUVAL")], [inv("i1", "F-2026-0012", "Duval Bâtiment", 1200)]);
    expect(s[0]).toMatchObject({ targetId: "i1", sure: false });
  });
  it("montant seul, sans nom ni numéro : aucune proposition", () => {
    expect(suggestMatches([tx("t1", 1200, "VIR INCONNU")], [inv("i1", "F-2026-0012", "Duval Bâtiment", 1200)])).toHaveLength(0);
  });
  it("une sortie va vers une dépense, jamais vers une facture client", () => {
    const s = suggestMatches([tx("t1", -480, "CB POINT P LYON")], [inv("i1", "F-1", "Point P", 480), exp("e1", "Point P Lyon", 480)]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ kind: "expense", targetId: "e1" });
  });
  it("règlement partiel : accepté si le numéro figure dans le libellé", () => {
    const s = suggestMatches([tx("t1", 500, "ACOMPTE F-2026-0012")], [inv("i1", "F-2026-0012", "Duval", 1200)]);
    expect(s[0]).toMatchObject({ targetId: "i1", amount: 500, sure: false });
  });
  it("un montant supérieur au solde est refusé ; une pièce n'est pas utilisée deux fois", () => {
    expect(suggestMatches([tx("t1", 1300, "F-2026-0012 DUVAL")], [inv("i1", "F-2026-0012", "Duval", 1200)])).toHaveLength(0);
    const two = suggestMatches([tx("t1", 1200, "F-2026-0012 DUVAL"), tx("t2", 1200, "F-2026-0012 DUVAL", "2026-10-20")], [inv("i1", "F-2026-0012", "Duval", 1200)]);
    expect(two).toHaveLength(1);
  });
  it("deux factures de même montant : pas d'office", () => {
    const s = suggestMatches([tx("t1", 1200, "VIR DUVAL F-2026-0012")], [inv("i1", "F-2026-0012", "Duval", 1200), inv("i2", "F-2026-0099", "Duval", 1200)]);
    expect(s[0]!.targetId).toBe("i1");
  });
  it("proposition de l'IA : vérifiée par le code, jamais sûre", () => {
    expect(verifyAiSuggestion(tx("t1", 1200, "x"), inv("i1", "F", "D", 1200))).toMatchObject({ source: "ia", sure: false });
    expect(verifyAiSuggestion(tx("t1", 1200, "x"), exp("e1", "D", 1200))).toBeNull();
    expect(verifyAiSuggestion(tx("t1", 1500, "x"), inv("i1", "F", "D", 1200))).toBeNull();
    expect(verifyAiSuggestion(tx("t1", 1200, "x"), undefined)).toBeNull();
  });
});
