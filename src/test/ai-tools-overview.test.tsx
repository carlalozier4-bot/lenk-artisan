import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f, createServerFn: () => ({ middleware: () => ({ inputValidator: () => ({ handler: () => ({}) }), handler: () => ({}) }) }) }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: unknown }) => <a>{children as never}</a> }));
vi.mock("@/lib/business-ai.functions", () => ({ getAiQuota: async () => ({ used: 7, quota: 5, credits: 2, unlimited: false }) }));
vi.mock("@/lib/fiscal-advisor.functions", () => ({ getFiscalAdvisorStatus: async () => ({ used: 1, free: 1, credits: 2 }), startFiscalCheckout: async () => ({ url: "" }) }));
vi.mock("@/lib/assistant.functions", () => ({ getChatStatus: async () => ({ used: 4, free: 4, credits: 0 }), startChatCheckout: async () => ({ url: "" }) }));
vi.mock("@/lib/ledger-analysis.functions", () => ({ getAnalysisOverview: async () => ({ status: { used: 1, free: 2, credits: 0 }, analyses: [] }), startAnalysisCheckout: async () => ({ url: "" }), startImportCheckout: async () => ({ url: "" }) }));
vi.mock("@/lib/billing.functions", () => ({ startPackCheckout: async () => ({ url: "" }) }));
vi.mock("@/lib/ai-credits.functions", () => ({ getAiAutoRecharge: async () => { throw new Error("Réservé au dirigeant"); }, saveAiAutoRecharge: async () => ({}) }));
vi.mock("@/lib/ledger.functions", () => ({ getImportStatus: async () => ({ used: 5, included: 2, credits: 0 }) }));
vi.mock("@/lib/voice.functions", () => ({ getVoiceStatus: async () => ({ client: { used: 1, allowance: 1, credits: 3 }, report: { used: 0, allowance: 1, credits: 0 }, quote: { used: 1, allowance: 1, credits: 0 } }) }));
vi.mock("@/lib/voice-credits.functions", () => ({ listVoiceBuyers: async () => ({ owner: true, buyers: [] }), startVoiceCheckout: async () => ({ url: "" }), getAutoRecharge: async () => ({}), saveAutoRecharge: async () => ({}), distributeVoice: async () => ({}), requestVoiceWaiver: async () => ({}), listVoiceWaivers: async () => [], decideVoiceWaiver: async () => ({}) }));
import { AiToolsOverview } from "@/components/app/AiToolsOverview";

describe("Mes outils IA", () => {
  it("sépare chaque outil et ne dépasse jamais le quota inclus (plus de « 7 sur 5 »)", async () => {
    render(<QueryClientProvider client={new QueryClient()}><AiToolsOverview companyId="c1" /></QueryClientProvider>);
    expect(await screen.findByText("5 sur 5 incluses ce mois-ci")).toBeTruthy();
    expect(screen.getByText("2 lectures en réserve (achetées, sans expiration)")).toBeTruthy();
    expect(screen.getByText("2 sur 2 imports offerts à l’inscription")).toBeTruthy();
    expect(screen.getByText("1 sur 2 analyses offertes à l’inscription")).toBeTruthy();
    expect(screen.getByText("4 sur 4 messages offerts ce mois-ci (4 à l’inscription, puis 2 par mois)")).toBeTruthy();
    expect(await screen.findByText("1 sur 1 question offerte ce mois-ci")).toBeTruthy();
    expect(screen.getByText("2 questions en réserve (achetées, sans expiration)")).toBeTruthy();
    expect(screen.getByText(/2 questions 3,90 € · 5 questions 7,90 € · 10 questions 16,90 €/)).toBeTruthy();
    expect(screen.getByText(/Nouveau client : 3 commandes restantes/)).toBeTruthy();
    expect(screen.getByText(/Véhicule dicté : 1 commande restante/)).toBeTruthy();
  });
});
