import { describe, expect, it } from "vitest";
import { VOICE_PACKS, cartAmount, cartItems, cartPackCounts, voiceCartSchema, type VoiceCartLine } from "@/lib/voice";

const U1 = "11111111-1111-4111-8111-111111111111", U2 = "22222222-2222-4222-8222-222222222222";
const lines: VoiceCartLine[] = [
  { userId: U1, command: "client", pack: "v20", qty: 1 },
  { userId: U1, command: "report", pack: "v120", qty: 1 },
  { userId: U2, command: "quote", pack: "v20", qty: 2 },
  { userId: null, command: "client", pack: "v220", qty: 1 },
];

describe("panier de commandes vocales", () => {
  it("calcule le total en une seule fois pour plusieurs bénéficiaires et commandes", () => {
    expect(cartAmount(lines)).toBe(1000 + 5000 + 2000 + 8000);
  });
  it("calcule les crédits côté serveur à partir des packs", () => {
    const items = cartItems(lines);
    expect(items).toContainEqual({ userId: U1, command: "client", credits: VOICE_PACKS.v20.credits });
    expect(items).toContainEqual({ userId: U2, command: "quote", credits: VOICE_PACKS.v20.credits * 2 });
    expect(items).toContainEqual({ userId: null, command: "client", credits: VOICE_PACKS.v220.credits });
  });
  it("regroupe les lignes d'un même bénéficiaire et d'une même commande", () => {
    const items = cartItems([{ userId: U1, command: "client", pack: "v20", qty: 1 }, { userId: U1, command: "client", pack: "v120", qty: 1 }]);
    expect(items).toEqual([{ userId: U1, command: "client", credits: 140 }]);
  });
  it("regroupe les lignes de facture par taille de pack", () => {
    expect(cartPackCounts(lines)).toEqual([{ pack: "v20", qty: 3 }, { pack: "v120", qty: 1 }, { pack: "v220", qty: 1 }]);
  });
  it("refuse un pack inconnu, une quantité folle ou un bénéficiaire mal formé", () => {
    expect(voiceCartSchema.safeParse({ userId: U1, command: "client", pack: "v999", qty: 1 }).success).toBe(false);
    expect(voiceCartSchema.safeParse({ userId: U1, command: "client", pack: "v20", qty: 500 }).success).toBe(false);
    expect(voiceCartSchema.safeParse({ userId: "x", command: "client", pack: "v20", qty: 1 }).success).toBe(false);
    expect(voiceCartSchema.safeParse({ userId: null, command: "devis", pack: "v20", qty: 1 }).success).toBe(false);
  });
});
