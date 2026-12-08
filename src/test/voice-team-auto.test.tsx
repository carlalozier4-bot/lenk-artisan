import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { filterBuyers, leaderCanGive, leaderKeep, shouldAutoRecharge, autoRechargeSchema, evenShares, giveableFor, memberCap, allowedCommands } from "@/lib/voice";

const staff = Array.from({ length: 8 }, (_, i) => ({ userId: `00000000-0000-4000-8000-00000000000${i}`, name: i === 3 ? "Paul Équipier" : `Salarié ${i}`, role: "salarié" as const, post: i === 1 ? "Chef d’équipe · Maçon" : "Carreleur", leader: i === 1, allowed: i === 1 ? ["client", "report", "quote"] : ["report"], credits: { client: 0, report: 0, quote: 0 } }));
const subs = [{ userId: "00000000-0000-4000-8000-0000000000aa", name: "Plomberie Martin", role: "sous-traitant" as const, post: "Plomberie", leader: false, allowed: ["report"], credits: { client: 0, report: 0, quote: 0 } }];
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f, createServerFn: () => ({ middleware: () => ({ inputValidator: () => ({ handler: () => ({}) }), handler: () => ({}) }) }) }));
vi.mock("@/lib/voice-credits.functions", () => ({
  listVoiceBuyers: async () => ({ owner: true, buyers: [{ userId: null, name: "Moi (réserve de l’entreprise)", role: "dirigeant", post: "", leader: false, allowed: ["client", "report", "quote"], credits: { client: 4, report: 2, quote: 2 } }, ...staff, ...subs] }),
  startVoiceCheckout: async () => ({ url: "" }),
  getAutoRecharge: async () => ({ settings: { enabled: false, threshold: 3, pack: "v20", commands: ["client", "report", "quote"], monthlyCapCents: 10000, consent: false }, lastError: "", spentCents: 0, hasCustomer: true }),
  saveAutoRecharge: async () => ({ ok: true }),
  getTeamVoice: async () => ({ leader: true, team: "Équipe A", waiver: null, balances: [{ command: "client", credits: 8, received: 8, canGive: 0, shareable: false }, { command: "report", credits: 20, received: 20, canGive: 15, shareable: true }, { command: "quote", credits: 3, received: 3, canGive: 0, shareable: false }], members: [{ userId: "u1", name: "Paul", post: "Carreleur", reportCredits: 0, canReceive: 8 }, { userId: "u2", name: "Lea", post: "Maçon", reportCredits: 10, canReceive: 0 }] }),
  giveTeamVoice: async () => ({ left: 5 }), shareTeamVoiceEvenly: async () => ({ given: 15, members: 1 }), requestVoiceWaiver: async () => ({ ok: true }), distributeVoice: async () => ({ ok: true, count: 1 }), listVoiceWaivers: async () => [], decideVoiceWaiver: async () => ({ ok: true }),
}));
import { BuyVoiceCommands } from "@/components/app/BuyVoiceCommands";
import { TeamVoiceCredits } from "@/components/app/TeamVoiceCredits";
const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe("règles du chef d'équipe et du rachat automatique", () => {
  it("le chef d'équipe garde 25 % de ce qu'il a reçu", () => {
    expect(leaderKeep(20)).toBe(5);
    expect(leaderKeep(10)).toBe(3);
    expect(leaderCanGive(20, 20)).toBe(15);
    expect(leaderCanGive(6, 20)).toBe(1); // il a déjà utilisé une partie : le quota reste intact
    expect(leaderCanGive(5, 20)).toBe(0);
    expect(leaderCanGive(0, 0)).toBe(0);
  });
  it("ne rachète qu'avec le feu vert, sous le seuil, pour une commande choisie, dans le plafond", () => {
    const cfg = { enabled: true, threshold: 3, pack: "v20" as const, commands: ["report"], monthlyCapCents: 5000 };
    expect(shouldAutoRecharge(cfg, "report", 2, 0)).toBe(true);
    expect(shouldAutoRecharge(cfg, "report", 3, 0)).toBe(false); // seuil non franchi
    expect(shouldAutoRecharge(cfg, "client", 1, 0)).toBe(false); // commande non choisie
    expect(shouldAutoRecharge({ ...cfg, enabled: false }, "report", 0, 0)).toBe(false);
    expect(shouldAutoRecharge(cfg, "report", 0, 4500)).toBe(false); // 45 € + 10 € > 50 €
    expect(shouldAutoRecharge(cfg, "report", 0, 4000)).toBe(true);
  });
  it("refuse un seuil ou un plafond hors limites", () => {
    const ok = { enabled: true, threshold: 3, pack: "v20", commands: ["client"], monthlyCapCents: 10000, consent: true };
    expect(autoRechargeSchema.safeParse(ok).success).toBe(true);
    expect(autoRechargeSchema.safeParse({ ...ok, monthlyCapCents: 5_000_000 }).success).toBe(false);
    expect(autoRechargeSchema.safeParse({ ...ok, commands: [] }).success).toBe(false);
  });
  it("cherche par nom ou par poste, sans accents", () => {
    expect(filterBuyers(staff, "chef d'equipe").map((b) => b.name)).toEqual(["Salarié 1"]);
    expect(filterBuyers(staff, "equipier").map((b) => b.name)).toEqual(["Paul Équipier"]);
    expect(filterBuyers(staff, "").length).toBe(8);
  });
});

describe("fenêtre commandes vocales", () => {
  it("achat : seulement la réserve de l'entreprise et le rachat automatique", async () => {
    wrap(<BuyVoiceCommands />);
    fireEvent.click(await screen.findByRole("button", { name: /Acheter plus de commandes/ }));
    expect(await screen.findByRole("tab", { name: "Acheter des commandes vocales" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Distribution de crédits" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Réserve de l’entreprise" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Salariés" })).toBeNull();
    expect(await screen.findByRole("region", { name: "Rachat automatique" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Activer le rachat automatique/ }).hasAttribute("disabled")).toBe(true); // sans consentement
  });
  it("distribution : recherche toujours visible, 5 salariés puis déplier, chefs d'équipe seuls à recevoir client et devis", async () => {
    wrap(<BuyVoiceCommands />);
    fireEvent.click(await screen.findByRole("button", { name: /Acheter plus de commandes/ }));
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Distribution de crédits" }), { button: 0 });
    const sal = await screen.findByRole("region", { name: "Salariés" });
    expect(within(sal).getByRole("searchbox")).toBeTruthy();
    expect(within(sal).getAllByRole("group").length).toBe(5);
    fireEvent.click(within(sal).getByRole("button", { name: /Déplier \(3 autres\)/ }));
    expect(within(sal).getAllByRole("group").length).toBe(8);
    expect(within(sal).getAllByLabelText(/Nouveau client à donner/).length).toBe(1); // le seul chef d'équipe
    fireEvent.change(within(sal).getByRole("searchbox"), { target: { value: "chef d'équipe" } });
    expect(within(sal).getAllByRole("group").length).toBe(1);
    expect(screen.queryByRole("region", { name: "Sous-traitants et extras" })).toBeNull(); // BTP uniquement
  });
  it("distribution : bloque au-delà de la réserve", async () => {
    wrap(<BuyVoiceCommands />);
    fireEvent.click(await screen.findByRole("button", { name: /Acheter plus de commandes/ }));
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Distribution de crédits" }), { button: 0 });
    const sub = (await screen.findAllByLabelText(/Compte rendu à donner à/))[0]!;
    fireEvent.change(sub, { target: { value: "3" } }); // la réserve n'a que 2 comptes rendus
    expect(screen.getByRole("button", { name: /Distribuer ces commandes/ }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("alert").textContent).toMatch(/La réserve ne suffit pas pour « Compte rendu »/);
    fireEvent.change(sub, { target: { value: "2" } });
    expect(screen.getByRole("button", { name: /Distribuer ces commandes/ }).hasAttribute("disabled")).toBe(false);
  });
});

describe("espace du chef d'équipe", () => {
  it("garde nouveau client et devis pour lui, et bloque le favoritisme", async () => {
    wrap(<TeamVoiceCredits />);
    expect(await screen.findByText(/dont 15 partageables/)).toBeTruthy();
    expect(screen.getAllByText("gardées pour vous").length).toBe(2);
    expect(screen.getByRole("button", { name: /Partager équitablement/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Membre de l’équipe"), { target: { value: "u1" } });
    fireEvent.change(screen.getByLabelText("Quantité à donner"), { target: { value: "9" } });
    expect(screen.getByRole("button", { name: /Donner ces commandes/ }).hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByLabelText("Quantité à donner"), { target: { value: "8" } });
    expect(screen.getByRole("button", { name: /Donner ces commandes/ }).hasAttribute("disabled")).toBe(false);
    fireEvent.change(screen.getByLabelText("Membre de l’équipe"), { target: { value: "u2" } });
    expect(screen.getByRole("button", { name: /Donner ces commandes/ }).hasAttribute("disabled")).toBe(true); // déjà le mieux servi
  });
});

describe("quota du chef d'équipe et autorisation", () => {
  it("une autorisation de la direction abaisse le quota gardé", () => {
    expect(leaderKeep(20)).toBe(5);
    expect(leaderKeep(20, 3)).toBe(2);
    expect(leaderKeep(20, 99)).toBe(0);
    expect(giveableFor("report", 20, 20, 3)).toBe(18);
    expect(allowedCommands(false)).toEqual(["report"]);
    expect(allowedCommands(true)).toEqual(["client", "report", "quote"]);
  });
});

describe("partage équitable", () => {
  it("ne redistribue que les comptes rendus", () => {
    expect(giveableFor("report", 20, 20)).toBe(15);
    expect(giveableFor("client", 20, 20)).toBe(0);
    expect(giveableFor("quote", 20, 20)).toBe(0);
  });
  it("répartit à niveau égal : les moins pourvus d'abord, personne ne reçoit tout", () => {
    expect(evenShares(15, [0, 0, 0])).toEqual([5, 5, 5]);
    expect(evenShares(10, [0, 10])).toEqual([10, 0]); // celui qui en a déjà 10 ne reçoit rien tant que l'autre est en dessous
    expect(evenShares(10, [0, 4])).toEqual([7, 3]);
    expect(evenShares(7, [0, 0, 0]).reduce((a, b) => a + b, 0)).toBe(7);
    expect(Math.max(...evenShares(7, [0, 0, 0])) - Math.min(...evenShares(7, [0, 0, 0]))).toBeLessThanOrEqual(1);
    expect(evenShares(5, [])).toEqual([]);
  });
  it("plafonne chaque membre au niveau commun", () => {
    expect(memberCap(15, [0, 0, 0], 0)).toBe(5);
    expect(memberCap(15, [0, 10], 0)).toBe(13); // niveau = ceil(25/2) = 13
    expect(memberCap(15, [0, 10], 1)).toBe(3);
    expect(memberCap(0, [0, 0], 0)).toBe(0);
    expect(memberCap(10, [], 0)).toBe(0);
  });
});
