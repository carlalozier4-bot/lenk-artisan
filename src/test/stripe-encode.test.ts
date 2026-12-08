// @vitest-environment node
import { describe, expect, it } from "vitest";
import { encodeForm } from "@/lib/stripe.server";
describe("encodage des paramètres Stripe", () => {
  it("imbrique objets et tableaux au format a[b][0][c]", () => {
    const form = encodeForm({ mode: "payment", metadata: { plan: "autonome" }, line_items: [{ quantity: 1, price_data: { currency: "eur", unit_amount: 19700 } }], skipped: undefined, none: null });
    expect(form.toString()).toBe(new URLSearchParams([
      ["mode", "payment"], ["metadata[plan]", "autonome"], ["line_items[0][quantity]", "1"],
      ["line_items[0][price_data][currency]", "eur"], ["line_items[0][price_data][unit_amount]", "19700"],
    ]).toString());
  });
  it("encode les booléens en texte", () => {
    expect(encodeForm({ invoice_creation: { enabled: true } }).get("invoice_creation[enabled]")).toBe("true");
  });
});
