import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billVipExtra } from "../lib/stripe.server";

describe("billVipExtra (Stripe simulé, aucun débit réel)", () => {
  const calls: Array<{ url: string; key: string | null; body: string }> = [];
  beforeEach(() => {
    calls.length = 0;
    process.env["STRIPE_SECRET_KEY"] = "sk_test_x";
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: { headers: Record<string, string>; body?: string }) => {
      calls.push({ url, key: init.headers["Idempotency-Key"] ?? null, body: init.body ?? "" });
      return new Response(JSON.stringify({ id: "in_1" }), { status: 200 });
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env["STRIPE_SECRET_KEY"]; });

  it("paiement unique : ligne + facture envoyée, clés d'idempotence par chantier", async () => {
    const r = await billVipExtra({ projectId: "p1", projectName: "Maison Durand", customerId: "cus_1", amountCents: 200, subscription: false });
    expect(r.invoiceId).toBe("in_1");
    expect(calls.map((c) => c.url.split(".com")[1])).toEqual(["/v1/invoiceitems", "/v1/invoices", "/v1/invoices/in_1/finalize", "/v1/invoices/in_1/send"]);
    expect(calls.every((c) => c.key?.includes("p1"))).toBe(true);
    expect(calls[0]!.body).toContain("amount=200");
  });

  it("abonnement : seulement une ligne en attente pour la prochaine facture", async () => {
    const r = await billVipExtra({ projectId: "p2", projectName: "X", customerId: "cus_1", amountCents: 200, subscription: true });
    expect(r.invoiceId).toBeNull();
    expect(calls).toHaveLength(1);
  });
});
