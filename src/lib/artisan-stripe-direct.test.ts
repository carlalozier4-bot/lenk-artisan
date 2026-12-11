import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  checkoutBranding,
  directConfig,
  directMissing,
  directRequested,
  itemsTotalCents,
  preorderItems,
  SHIPPING_LABEL,
} from "./artisan-stripe-direct";
import { handleDirectWebhook } from "@/routes/api/stripe-direct-webhook";

const CO = "9326a19b-703a-4081-9610-0f93fece96b5";
const env = {
  STRIPE_DIRECT_COMPANY_ID: CO,
  STRIPE_DIRECT_KEY: "rk_live_abc123",
  STRIPE_DIRECT_WEBHOOK_SECRET: "whsec_test_secret",
};

describe("mode compte direct : configuration", () => {
  it("s'active seulement pour l'entreprise désignée, avec clé et secret valides", () => {
    expect(directConfig(env, CO)).toEqual({
      key: "rk_live_abc123",
      webhookSecret: "whsec_test_secret",
      mode: "live",
    });
    expect(directConfig(env, CO.toUpperCase())).not.toBeNull();
    expect(directConfig(env, "00000000-0000-0000-0000-000000000000")).toBeNull();
    expect(directConfig({ ...env, STRIPE_DIRECT_KEY: "pk_live_x" }, CO)).toBeNull();
    expect(directConfig({ ...env, STRIPE_DIRECT_WEBHOOK_SECRET: "" }, CO)).toBeNull();
    expect(directConfig({}, CO)).toBeNull();
  });
  it("bascule en test avec les variables de test, et refuse les clés du mauvais mode", () => {
    const testEnv = {
      ...env,
      STRIPE_DIRECT_MODE: "test",
      STRIPE_DIRECT_TEST_KEY: "rk_test_xyz",
      STRIPE_DIRECT_TEST_WEBHOOK_SECRET: "whsec_t",
    };
    expect(directConfig(testEnv, CO)).toEqual({
      key: "rk_test_xyz",
      webhookSecret: "whsec_t",
      mode: "test",
    });
    expect(directConfig({ ...testEnv, STRIPE_DIRECT_TEST_KEY: "rk_live_abc" }, CO)).toBeNull();
    expect(directConfig({ ...env, STRIPE_DIRECT_KEY: "rk_test_abc" }, CO)).toBeNull();
    expect(directMissing({ STRIPE_DIRECT_COMPANY_ID: CO, STRIPE_DIRECT_MODE: "test" }, CO)).toEqual(
      ["STRIPE_DIRECT_TEST_KEY", "STRIPE_DIRECT_TEST_WEBHOOK_SECRET"],
    );
  });
  it("dit ce qui manque, sans montrer de valeur", () => {
    expect(directMissing(env, CO)).toEqual([]);
    expect(directMissing({ STRIPE_DIRECT_COMPANY_ID: CO }, CO)).toEqual([
      "STRIPE_DIRECT_KEY",
      "STRIPE_DIRECT_WEBHOOK_SECRET",
    ]);
    expect(directRequested({ STRIPE_DIRECT_COMPANY_ID: CO }, CO)).toBe(true);
    expect(directRequested({}, CO)).toBe(false);
  });
});

describe("lignes du paiement d'une précommande", () => {
  it("ajoute les frais d'envoi une seule fois, accessoires compris", () => {
    const { items, shippingCents } = preorderItems({
      product: { name: "Zeste", priceTtc: 37 },
      quantity: 2,
      accessories: [
        { name: "Éteignoir", priceTtc: 9 },
        { name: "Coupelle", priceTtc: 7 },
      ],
      shippingTtc: 6,
    });
    expect(items.filter((i) => i.name === SHIPPING_LABEL)).toHaveLength(1);
    expect(shippingCents).toBe(600);
    expect(itemsTotalCents(items)).toBe(37_00 * 2 + 9_00 + 7_00 + 6_00);
  });
  it("ignore un accessoire sans prix et un port nul", () => {
    const { items, shippingCents } = preorderItems({
      product: { name: "Hammam blanc", priceTtc: 39 },
      quantity: 1,
      accessories: [{ name: "Brûle-parfum", priceTtc: 0 }],
      shippingTtc: 0,
    });
    expect(items).toEqual([{ name: "Hammam blanc", amountCents: 3900, quantity: 1 }]);
    expect(shippingCents).toBe(0);
  });
  it("arrondit au centime (5,99 €)", () => {
    const { shippingCents } = preorderItems({
      product: { name: "Brioche chaude", priceTtc: 36 },
      quantity: 1,
      accessories: [],
      shippingTtc: 5.99,
    });
    expect(shippingCents).toBe(599);
  });
});

describe("webhook du compte direct", () => {
  const sign = (payload: string, secret = env.STRIPE_DIRECT_WEBHOOK_SECRET) => {
    const t = Math.floor(Date.now() / 1000);
    const v1 = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
    return `t=${t},v1=${v1}`;
  };
  const req = (body: unknown, sig?: string) => {
    const payload = JSON.stringify(body);
    return new Request("https://x/api/stripe-direct-webhook", {
      method: "POST",
      body: payload,
      headers: { "stripe-signature": sig ?? sign(payload) },
    });
  };
  const event = (meta: Record<string, string>, payment_status = "paid") => ({
    id: "evt_1",
    type: "checkout.session.completed",
    data: { object: { payment_status, metadata: meta } },
  });

  it("refuse tout si le mode direct n'est pas configuré", async () => {
    const r = await handleDirectWebhook(req(event({})), {});
    expect(r.status).toBe(500);
  });
  it("refuse une signature fausse", async () => {
    const body = event({ kind: "art_reservation", company_id: CO });
    const r = await handleDirectWebhook(req(body, sign(JSON.stringify(body), "whsec_autre")), env);
    expect(r.status).toBe(400);
  });
  it("ignore une autre entreprise, un paiement non abouti et les autres événements", async () => {
    const other = await handleDirectWebhook(
      req(event({ kind: "art_reservation", company_id: "00000000-0000-0000-0000-000000000000" })),
      env,
    );
    expect(await other.text()).toBe("ignoré");
    const unpaid = await handleDirectWebhook(
      req(event({ kind: "art_reservation", company_id: CO }, "unpaid")),
      env,
    );
    expect(await unpaid.text()).toBe("ignoré");
    const misc = await handleDirectWebhook(
      req({ id: "evt_2", type: "charge.refunded", data: { object: {} } }),
      env,
    );
    expect(await misc.text()).toBe("ignoré");
  });
});

describe("apparence de la page de paiement", () => {
  it("lit fond, bouton, police et bords, avec le nom de l'atelier", () => {
    expect(
      checkoutBranding(
        { STRIPE_DIRECT_BRANDING: "#140B0C,#D4AF6A,raleway,pill" },
        "Petit théâtre de cire ",
      ),
    ).toEqual({
      display_name: "Petit théâtre de cire",
      background_color: "#140B0C",
      button_color: "#D4AF6A",
      font_family: "raleway",
      border_style: "pill",
    });
  });
  it("ignore les valeurs invalides au lieu de casser le paiement", () => {
    expect(checkoutBranding({ STRIPE_DIRECT_BRANDING: "noir,#zzz,comic_sans,etoile" }, "")).toEqual(
      {},
    );
    expect(checkoutBranding({}, "Atelier")).toEqual({ display_name: "Atelier" });
  });
});
