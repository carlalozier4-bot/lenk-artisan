import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f, createServerFn: () => ({ middleware: () => ({ inputValidator: () => ({ handler: () => ({}) }), handler: () => ({}) }) }) }));
const sent = vi.fn(async (_a?: unknown) => ({ ok: true, published: false, awaiting: "direction" }));
vi.mock("@/lib/reports.functions", () => ({
  dictateReport: async () => ({ transcript: "" }), submitReport: (a: unknown) => sent(a), listMyReports: async () => [],
  listReportsToReview: async () => ({
    pending: [{ id: "r1", projectId: "p", projectName: "Maison Dupont", date: "2026-11-17", text: "Pose des placos terminée.", original: "", edited: false, authorName: "Paul", authorKind: "externe", status: "pending", createdAt: "", decidedByName: "", decisionNote: "" }],
    history: [],
  }),
  decideReport: async () => ({ ok: true }),
}));
vi.mock("@/lib/voice-credits.functions", () => ({ listVoiceBuyers: async () => ({ owner: true, buyers: [{ userId: null, name: "Moi (réserve de l’entreprise)", role: "dirigeant", credits: { client: 0, report: 0, quote: 0 } }] }), startVoiceCheckout: async () => ({ url: "" }), getAutoRecharge: async () => ({}), saveAutoRecharge: async () => ({}), distributeVoice: async () => ({}), requestVoiceWaiver: async () => ({}), listVoiceWaivers: async () => [], decideVoiceWaiver: async () => ({}) }));
vi.mock("@/lib/voice.functions", () => ({ getVoiceStatus: async () => ({ client: { used: 0, allowance: 1, credits: 4 }, report: { used: 0, allowance: 1, credits: 2 }, quote: { used: 0, allowance: 1, credits: 2 } }) }));
import { VoiceReport } from "@/components/app/VoiceReport";
import { ReportsReview } from "@/components/app/ReportsReview";
const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe("comptes rendus : écrans", () => {
  it("auteur : écrire à la main, relire, cocher, envoyer pour validation", async () => {
    wrap(<VoiceReport projects={[{ id: "11111111-1111-4111-8111-111111111111", name: "Maison Dupont" }]} />);
    expect(await screen.findByText(/3 dictées restantes/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Écrire à la main/ }));
    fireEvent.change(screen.getByLabelText("Compte rendu"), { target: { value: "Dalles posées sur le salon." } });
    const send = screen.getByRole("button", { name: /Envoyer pour validation/ }) as HTMLButtonElement;
    expect(send.disabled).toBe(true); // pas relu
    fireEvent.click(screen.getByRole("checkbox"));
    expect(send.disabled).toBe(false);
  });
  it("dirigeant : deux choix, publier ou garder", async () => {
    wrap(<VoiceReport ownerMode companyId="22222222-2222-4222-8222-222222222222" projects={[{ id: "p", name: "A" }]} />);
    fireEvent.click(await screen.findByRole("button", { name: /Écrire à la main/ }));
    expect(screen.getByRole("button", { name: /Publier dans l’espace client/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Enregistrer sans publier/ })).toBeTruthy();
  });
  it("validation : texte modifiable, publier ou refuser", async () => {
    wrap(<ReportsReview />);
    expect(await screen.findByText(/Maison Dupont/)).toBeTruthy();
    expect((screen.getByLabelText(/Texte \(vous pouvez/) as HTMLTextAreaElement).value).toMatch(/placos/);
    expect(screen.getByRole("button", { name: /Publier au client/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Refuser/ }));
    expect((screen.getByRole("button", { name: /Confirmer le refus/ }) as HTMLButtonElement).disabled).toBe(true); // motif requis
  });
});
