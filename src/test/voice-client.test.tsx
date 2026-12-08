import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f, createServerFn: () => ({ middleware: () => ({ inputValidator: () => ({ handler: () => ({}) }), handler: () => ({}) }) }) }));
vi.mock("@/lib/voice-credits.functions", () => ({ listVoiceBuyers: async () => ({ owner: true, buyers: [{ userId: null, name: "Moi (réserve de l’entreprise)", role: "dirigeant", credits: { client: 0, report: 0, quote: 0 } }] }), startVoiceCheckout: async () => ({ url: "" }), getAutoRecharge: async () => ({}), saveAutoRecharge: async () => ({}), distributeVoice: async () => ({}), requestVoiceWaiver: async () => ({}), listVoiceWaivers: async () => [], decideVoiceWaiver: async () => ({}) }));
vi.mock("@/lib/voice.functions", () => ({
  getVoiceStatus: async () => ({ client: { used: 3, allowance: 10, credits: 2 }, report: { used: 0, allowance: 30, credits: 0 }, quote: { used: 0, allowance: 10, credits: 0 } }),
  dictateClient: async () => ({}), submitVoiceClient: async () => ({}),
}));
import { VoiceClient } from "@/components/app/VoiceClient";

describe("VoiceClient", () => {
  it("affiche les consignes, le bouton de dictée et les commandes restantes", async () => {
    render(<QueryClientProvider client={new QueryClient()}><VoiceClient /></QueryClientProvider>);
    expect(screen.getByText(/supprimée : seul le texte est conservé/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Dicter un nouveau client/ })).toBeTruthy();
    expect(await screen.findByRole("button", { name: /Acheter plus de commandes/ })).toBeTruthy();
    expect(await screen.findByText(/9 commandes restantes/)).toBeTruthy(); // 10 − 3 + 2
  });
});
