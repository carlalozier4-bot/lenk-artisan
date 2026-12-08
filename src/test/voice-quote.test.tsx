import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanQuoteDraft, draftTotal, matchByName, quoteDraftIssues, quoteDraftWarnings, type QuoteDraft } from "@/lib/voice";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f, createServerFn: () => ({ middleware: () => ({ inputValidator: () => ({ handler: () => ({}) }), handler: () => ({}) }) }) }));
vi.mock("@/lib/voice.functions", () => ({
  getVoiceStatus: async () => ({ client: { used: 0, allowance: 1, credits: 4 }, report: { used: 0, allowance: 1, credits: 2 }, quote: { used: 1, allowance: 1, credits: 1 } }),
  dictateQuote: async () => ({}), submitVoiceQuote: async () => ({}),
}));
vi.mock("@/lib/voice-credits.functions", () => ({ listVoiceBuyers: async () => ({ owner: true, buyers: [] }), startVoiceCheckout: async () => ({ url: "" }), getAutoRecharge: async () => ({}), saveAutoRecharge: async () => ({}), distributeVoice: async () => ({}), requestVoiceWaiver: async () => ({}), listVoiceWaivers: async () => [], decideVoiceWaiver: async () => ({}) }));
import { VoiceQuote } from "@/components/app/VoiceQuote";

const C = "11111111-1111-4111-8111-111111111111";
const clients = [{ id: "a", name: "Sophie Martin" }, { id: "b", name: "Martin Dubois" }, { id: "c", name: "Société Durand BTP" }];

describe("devis dicté : règles", () => {
  it("retrouve le client cité à l'oral seulement si la correspondance est unique", () => {
    expect(matchByName("sophie martin", clients)).toBe("a");
    expect(matchByName("Société Durand", clients)).toBe("c");
    expect(matchByName("Martin", clients)).toBeNull(); // deux Martin : la personne choisit
    expect(matchByName("", clients)).toBeNull();
    expect(matchByName("Lefèvre", clients)).toBeNull();
  });
  it("ignore accents et majuscules", () => {
    expect(matchByName("SOCIETE DURAND BTP", clients)).toBe("c");
  });
  it("bloque l'envoi sans client, sans intitulé, sans ligne ou avec une ligne incomplète", () => {
    const d: QuoteDraft = { clientId: null, projectId: null, name: "", notes: "", lines: [] };
    expect(quoteDraftIssues(d)).toEqual(["Choisissez le client.", "Donnez un intitulé au devis.", "Ajoutez au moins une ligne."]);
    expect(quoteDraftIssues({ ...d, clientId: C, name: "SDB", lines: [{ name: "", unit: "u", quantity: 0, unitPrice: 10 }] })).toEqual(["Ligne 1 : désignation manquante.", "Ligne 1 : quantité manquante."]);
  });
  it("laisse passer une ligne à 0 € mais l'annonce", () => {
    const d: QuoteDraft = { clientId: C, projectId: null, name: "SDB", notes: "", lines: [{ name: "Dépose baignoire", unit: "forfait", quantity: 1, unitPrice: 0 }] };
    expect(quoteDraftIssues(d)).toEqual([]);
    expect(quoteDraftWarnings(d)).toEqual(["Ligne 1 (« Dépose baignoire ») : prix à 0 € — à compléter."]);
  });
  it("calcule le total HT et nettoie les lignes vides", () => {
    const d = cleanQuoteDraft({ clientId: C, projectId: null, name: " SDB ", notes: "", lines: [{ name: " Carrelage ", unit: "", quantity: 12, unitPrice: 45 }, { name: "", unit: "u", quantity: 0, unitPrice: 0 }] });
    expect(d.lines).toEqual([{ name: "Carrelage", unit: "u", quantity: 12, unitPrice: 45 }]);
    expect(d.name).toBe("SDB");
    expect(draftTotal(d)).toBe(540);
  });
});

describe("VoiceQuote", () => {
  it("affiche la dictée, les commandes restantes et l'achat de commandes", async () => {
    render(<QueryClientProvider client={new QueryClient()}><VoiceQuote ownerMode /></QueryClientProvider>);
    expect(screen.getByRole("button", { name: /Dicter un devis/ })).toBeTruthy();
    expect(await screen.findByText(/1 commande restante ce mois-ci/)).toBeTruthy();
    expect(await screen.findByRole("button", { name: /Acheter plus de commandes/ })).toBeTruthy();
  });
});
