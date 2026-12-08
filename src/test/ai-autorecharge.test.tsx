import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AI_TOOL_DEFS, AI_TOOL_KEYS, aiAutoRechargeSchema, defaultAiAutoRecharge, packOf, shouldAutoRechargeAi } from "@/lib/ai-tools";
import { maybeAutoRechargeAi } from "@/lib/ai-autorecharge.server";

const base = { enabled: true, threshold: 3, pack: "pack30", monthlyCapCents: 5000, consent: true };

describe("rachat automatique des outils IA — règles", () => {
  it("se déclenche sous le seuil, jamais sans accord, jamais au-delà du plafond mensuel", () => {
    expect(shouldAutoRechargeAi(base, "receipts", 2, 0)).toBe(true);
    expect(shouldAutoRechargeAi(base, "receipts", 3, 0)).toBe(false);
    expect(shouldAutoRechargeAi({ ...base, consent: false }, "receipts", 0, 0)).toBe(false);
    expect(shouldAutoRechargeAi({ ...base, enabled: false }, "receipts", 0, 0)).toBe(false);
    expect(shouldAutoRechargeAi(base, "receipts", 0, 3900)).toBe(false); // 39 € déjà + 12 € > 50 €
    expect(shouldAutoRechargeAi(base, "receipts", 0, 3800)).toBe(true);
    expect(shouldAutoRechargeAi({ ...base, pack: "inconnu" }, "receipts", 0, 0)).toBe(false);
  });
  it("chaque outil a ses packs, au prix du catalogue, et des réglages par défaut valides mais désactivés", () => {
    for (const t of AI_TOOL_KEYS) {
      const d = defaultAiAutoRecharge(t);
      expect(d.enabled).toBe(false);
      expect(packOf(t, d.pack)).toBeTruthy();
      expect(d.threshold).toBeLessThanOrEqual(Math.max(...AI_TOOL_DEFS[t].thresholds));
      expect(aiAutoRechargeSchema.safeParse({ ...d, consent: true }).success).toBe(true);
    }
    expect(packOf("imports", "import12")).toMatchObject({ credits: 12, amount: 900 });
    expect(packOf("receipts", "pack30")).toMatchObject({ credits: 30, amount: 1200 });
    expect(aiAutoRechargeSchema.safeParse({ ...defaultAiAutoRecharge("chat"), pack: "pack30" }).success).toBe(false); // pack d'un autre outil
    expect(aiAutoRechargeSchema.safeParse({ ...defaultAiAutoRecharge("chat"), monthlyCapCents: 10 }).success).toBe(false);
  });
  it("les crédits achetés se reportent : chaque outil n'a qu'un solde qui ne baisse qu'à l'usage", () => {
    expect(AI_TOOL_KEYS.map((t) => AI_TOOL_DEFS[t].column).sort()).toEqual(["ai_credits", "analysis_credits", "chat_credits", "import_credits"]);
  });
});

/** Faux client Supabase en mémoire : juste ce qu'il faut pour le rachat automatique. */
function fakeSvc(opts: { cfg?: Record<string, unknown> | null; balance?: number; spent?: number; pending?: boolean; grantError?: boolean; customer?: string | null }) {
  const calls: { updates: Record<string, unknown>[]; rpcs: { name: string; args: Record<string, unknown> }[]; inserts: Record<string, unknown>[] } = { updates: [], rpcs: [], inserts: [] };
  const chain = (table: string) => {
    const state: { op?: string } = {};
    const api: Record<string, unknown> = {};
    const res = () => {
      if (table === "ai_autorecharge" && state.op === "select") return { data: opts.cfg === undefined ? { enabled: true, threshold: 3, pack: "pack30", monthly_cap_cents: 5000, consent_at: "2026-11-01" } : opts.cfg };
      if (table === "companies") return { data: { ai_credits: opts.balance ?? 0, stripe_customer_id: opts.customer === undefined ? "cus_1" : opts.customer } };
      if (table === "ai_auto_orders" && state.op === "select") return { data: opts.pending ? [{ id: "o0" }] : opts.spent ? [{ amount_cents: opts.spent }] : [] };
      if (table === "ai_auto_orders" && state.op === "insert") return { data: { id: "o1" }, error: null };
      return { data: null, error: null };
    };
    for (const m of ["select", "insert", "update", "eq", "gte", "limit", "maybeSingle"]) {
      api[m] = (...a: unknown[]) => {
        if (m === "select" && !state.op) state.op = "select";
        if (m === "insert") { state.op = "insert"; calls.inserts.push(a[0] as Record<string, unknown>); }
        if (m === "update") { state.op = "update"; calls.updates.push({ table, ...(a[0] as Record<string, unknown>) }); }
        return api;
      };
    }
    // « await » sur la chaîne : renvoie le résultat de la table.
    (api as { then: unknown }).then = (ok: (v: unknown) => unknown) => Promise.resolve(res()).then(ok);
    return api;
  };
  return { svc: { from: chain, rpc: async (name: string, args: Record<string, unknown>) => { calls.rpcs.push({ name, args }); return { error: name.startsWith("grant") && opts.grantError ? { message: "x" } : null }; } } as never, calls };
}

vi.mock("@/lib/stripe.server", () => ({ chargeOffSession: vi.fn(async (i: { amount: number; key: string }) => ({ id: "pi_1", amount: i.amount, key: i.key })) }));
vi.mock("../lib/stripe.server", () => ({ chargeOffSession: vi.fn(async (i: { amount: number }) => ({ id: "pi_1", amount: i.amount })) }));

describe("rachat automatique — exécution serveur", () => {
  it("solde sous le seuil : prélève le pack et crédite une seule fois (clé = identifiant du paiement)", async () => {
    const { svc, calls } = fakeSvc({ balance: 1 });
    expect(await maybeAutoRechargeAi(svc, "c1", "receipts")).toBe(true);
    expect(calls.rpcs).toEqual([{ name: "grant_ai_credits", args: { _company: "c1", _credits: 30, _pack: "auto_pack30", _session: "pi_1" } }]);
  });
  it("ne fait rien : solde suffisant, plafond atteint, rachat déjà en cours, pas de réglage, pas de carte", async () => {
    for (const o of [{ balance: 3 }, { balance: 0, spent: 4000 }, { balance: 0, pending: true }, { balance: 0, cfg: null }, { balance: 0, customer: null }]) {
      const { svc, calls } = fakeSvc(o);
      expect(await maybeAutoRechargeAi(svc, "c1", "receipts")).toBe(false);
      expect(calls.rpcs).toEqual([]);
    }
  });
  it("sans carte : met le rachat en pause avec un message visible, sans rien créditer", async () => {
    const { svc, calls } = fakeSvc({ balance: 0, customer: null });
    await maybeAutoRechargeAi(svc, "c1", "receipts");
    expect(calls.updates.some((u) => u["enabled"] === false && String(u["last_error"]).includes("carte"))).toBe(true);
  });
  it("paiement reçu mais crédits non ajoutés : pause + commande à vérifier (jamais silencieux)", async () => {
    const { svc, calls } = fakeSvc({ balance: 0, grantError: true });
    expect(await maybeAutoRechargeAi(svc, "c1", "receipts")).toBe(false);
    expect(calls.updates.some((u) => u["status"] === "to_check")).toBe(true);
    expect(calls.updates.some((u) => u["enabled"] === false && String(u["last_error"]).includes("support"))).toBe(true);
  });
});

vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f, createServerFn: () => ({ middleware: () => ({ inputValidator: () => ({ handler: () => ({}) }), handler: () => ({}) }) }) }));
const checkout = vi.fn(async (_a?: unknown) => ({ url: "" }));
const save = vi.fn(async (_a?: unknown) => ({ ok: true }));
vi.mock("@/lib/billing.functions", () => ({ startPackCheckout: (a: unknown) => checkout(a) }));
vi.mock("@/lib/assistant.functions", () => ({ startChatCheckout: (a: unknown) => checkout(a) }));
vi.mock("@/lib/ledger-analysis.functions", () => ({ startAnalysisCheckout: (a: unknown) => checkout(a), startImportCheckout: (a?: unknown) => checkout(a) }));
vi.mock("@/lib/ai-credits.functions", async () => {
  const { AI_TOOL_KEYS: keys, defaultAiAutoRecharge: def } = await import("@/lib/ai-tools");
  return {
    getAiAutoRecharge: async () => ({ hasCard: true, tools: Object.fromEntries(keys.map((t) => [t, { settings: def(t), lastError: t === "chat" ? "Carte refusée" : "", spentCents: 0 }])) }),
    saveAiAutoRecharge: (a: unknown) => save(a),
  };
});
import { BuyAiCredits } from "@/components/app/BuyAiCredits";

const wrap = (n: React.ReactNode) => <QueryClientProvider client={new QueryClient()}>{n}</QueryClientProvider>;

describe("« Acheter plus de … » dans Mes outils IA", () => {
  it("lectures : propose les packs, achète le pack choisi et rappelle que les crédits se reportent", async () => {
    render(wrap(<BuyAiCredits tool="receipts" />));
    fireEvent.click(await screen.findByText("Acheter plus de lectures"));
    expect(screen.getByText(/se reporte automatiquement sur les mois suivants/)).toBeTruthy();
    fireEvent.click(screen.getAllByText("Acheter")[1]!);
    await waitFor(() => expect(checkout).toHaveBeenCalledWith({ data: { pack: "pack30" } }));
  });
  it("imports : un seul pack, 12 imports pour 9 €", async () => {
    render(wrap(<BuyAiCredits tool="imports" />));
    fireEvent.click(await screen.findByText("Acheter plus d’imports de relevés"));
    expect(screen.getAllByText("Acheter")).toHaveLength(1);
    expect(screen.getByText(/^9 € · 0,75 € l’unité$/)).toBeTruthy();
  });
  it("rachat automatique : impossible d'activer sans accord, puis envoie seuil, pack et plafond choisis", async () => {
    render(wrap(<BuyAiCredits tool="analyses" />));
    fireEvent.click(await screen.findByText("Acheter plus d’analyses"));
    const activate = screen.getByText("Activer le rachat automatique") as HTMLButtonElement;
    expect(activate.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Seuil de rachat"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(activate);
    await waitFor(() => expect(save).toHaveBeenCalledWith({ data: { tool: "analyses", enabled: true, threshold: 2, pack: "analyse6", monthlyCapCents: 5000, consent: true } }));
  });
  it("affiche la raison quand un rachat a été mis en pause", async () => {
    render(wrap(<BuyAiCredits tool="chat" />));
    fireEvent.click(await screen.findByText("Acheter plus de messages"));
    expect(screen.getByRole("alert").textContent).toContain("Carte refusée");
  });
});
