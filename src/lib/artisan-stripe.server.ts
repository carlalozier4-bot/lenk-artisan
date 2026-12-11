import type { ArtDb } from "./artisan-persist";
import {
  CHECKOUT_SUBMIT_TEXT,
  checkoutBranding,
  directConfig,
  preorderItems,
} from "./artisan-stripe-direct";

/**
 * Paiement par carte des commandes et précommandes : l'argent arrive directement sur le compte Stripe de
 * l'artisane, soit en « compte direct » (clé de son compte, webhook /api/stripe-direct-webhook), soit via
 * Stripe Connect Standard (webhook Connect). Le webhook marque la commande « Payé » : n° de facture,
 * livre des recettes et URSSAF suivent tout seuls.
 */
type Settings = {
  stripe_account_id: string | null;
  stripe_charges_enabled: boolean;
  trade_name: string;
};
const cents = (v: unknown) => Math.round(Number(v ?? 0) * 100);

async function settingsOf(db: ArtDb, companyId: string): Promise<Settings> {
  const { data } = await db
    .from("art_settings")
    .select("stripe_account_id,stripe_charges_enabled,trade_name")
    .eq("company_id", companyId)
    .maybeSingle();
  const s = (data ?? {}) as Partial<Settings>;
  return {
    stripe_account_id: s.stripe_account_id ?? null,
    stripe_charges_enabled: Boolean(s.stripe_charges_enabled),
    trade_name: s.trade_name ?? "",
  };
}

/** Où encaisser : compte direct de l'artisane (clé dans Netlify) ou compte connecté (Connect). */
export type PayTarget = { mode: "direct"; apiKey: string } | { mode: "connect"; account: string };

export async function payTarget(db: ArtDb, companyId: string): Promise<PayTarget | null> {
  const s = await settingsOf(db, companyId);
  const direct = directConfig(process.env, companyId);
  // Mode direct : la clé et le secret du webhook sont posés, et la vérification du compte a réussi.
  if (direct) return s.stripe_charges_enabled ? { mode: "direct", apiKey: direct.key } : null;
  return s.stripe_account_id && s.stripe_charges_enabled
    ? { mode: "connect", account: s.stripe_account_id }
    : null;
}

export async function stripeReady(db: ArtDb, companyId: string): Promise<boolean> {
  return (await payTarget(db, companyId)) !== null;
}

const targetArgs = (t: PayTarget) =>
  t.mode === "direct" ? { apiKey: t.apiKey } : { account: t.account };

/** Apparence de la page de paiement : seulement en compte direct (réglée dans Netlify par l'atelier). */
async function lookArgs(db: ArtDb, companyId: string, t: PayTarget) {
  if (t.mode !== "direct") return {};
  const s = await settingsOf(db, companyId);
  return {
    branding: checkoutBranding(process.env, s.trade_name) as Record<string, string>,
    submitText: CHECKOUT_SUBMIT_TEXT,
  };
}

/** Lien de paiement Stripe pour une commande non payée. */
export async function orderCheckout(
  db: ArtDb,
  companyId: string,
  orderId: string,
  origin: string,
): Promise<string> {
  const target = await payTarget(db, companyId);
  if (!target)
    throw new Error("Connectez d'abord votre compte Stripe dans Paramètres de l'atelier.");
  const { data: o } = await db
    .from("art_orders")
    .select("*")
    .eq("company_id", companyId)
    .eq("id", orderId)
    .single();
  if (!o) throw new Error("Commande introuvable.");
  if (o.payment_status === "Payé") throw new Error("Cette commande est déjà payée.");
  if (!(Number(o.total_ttc) > 0)) throw new Error("Le total de la commande est nul.");
  const [{ data: p }, { data: c }] = await Promise.all([
    o.product_id
      ? db.from("art_products").select("name").eq("id", o.product_id).maybeSingle()
      : { data: null },
    o.customer_id
      ? db.from("art_customers").select("email").eq("id", o.customer_id).maybeSingle()
      : { data: null },
  ]);
  const { createArtisanCheckout } = await import("./stripe.server");
  const session = await createArtisanCheckout({
    ...targetArgs(target),
    ...(await lookArgs(db, companyId, target)),
    email: String((c as { email?: string } | null)?.email ?? ""),
    // Un seul montant : le total de la commande (remise et port compris), pour payer exactement ce qui est facturé.
    items: [
      {
        name: `${String((p as { name?: string } | null)?.name ?? "Commande")} · ${String(o.ref)}`,
        amountCents: cents(o.total_ttc),
        quantity: 1,
      },
    ],
    metadata: { kind: "art_order", company_id: companyId, order_id: orderId },
    successUrl: `${origin}/precommande?paye=1`,
    cancelUrl: `${origin}/precommande?paye=0`,
  });
  await db
    .from("art_orders")
    .update({ stripe_session_id: session.id })
    .eq("company_id", companyId)
    .eq("id", orderId);
  return session.url;
}

/** Paiement direct d'une précommande juste après le formulaire (si Stripe est connecté et le produit a un prix). */
export async function reservationCheckout(
  db: ArtDb,
  companyId: string,
  reservationId: string,
  origin: string,
  slug: string,
  site?: string,
): Promise<string | null> {
  const target = await payTarget(db, companyId);
  if (!target) return null;
  const { data: st } = await db
    .from("art_settings")
    .select("stripe_pay_after_preorder,shipping_cost")
    .eq("company_id", companyId)
    .maybeSingle();
  if ((st as { stripe_pay_after_preorder?: boolean } | null)?.stripe_pay_after_preorder === false)
    return null;
  const { data: r } = await db
    .from("art_reservations")
    .select("*")
    .eq("company_id", companyId)
    .eq("id", reservationId)
    .single();
  if (!r || r.kind !== "Précommande" || !r.product_id) return null;
  const { data: p } = await db
    .from("art_products")
    .select("name,price_ttc")
    .eq("id", r.product_id)
    .maybeSingle();
  const price = Number((p as { price_ttc?: number } | null)?.price_ttc ?? 0);
  if (!(price > 0)) return null;
  // Accessoires ajoutés : précommandes de 1 rattachées, créées juste avant par la base.
  const accNames = String(r.accessories ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const accessories: { name: string; priceTtc: number }[] = [];
  for (const name of accNames) {
    const { data: ap } = await db
      .from("art_products")
      .select("name,price_ttc")
      .eq("company_id", companyId)
      .eq("name", name)
      .maybeSingle();
    accessories.push({
      name,
      priceTtc: Number((ap as { price_ttc?: number } | null)?.price_ttc ?? 0),
    });
  }
  // Frais d'envoi Mondial Relay : une seule fois par commande, accessoires compris.
  const { items, shippingCents } = preorderItems({
    product: { name: String((p as { name?: string }).name), priceTtc: price },
    quantity: Number(r.quantity ?? 1),
    accessories,
    shippingTtc: Number((st as { shipping_cost?: number } | null)?.shipping_cost ?? 0),
  });
  const { createArtisanCheckout } = await import("./stripe.server");
  const session = await createArtisanCheckout({
    ...targetArgs(target),
    ...(await lookArgs(db, companyId, target)),
    email: String(r.email ?? ""),
    items,
    metadata: {
      kind: "art_reservation",
      company_id: companyId,
      reservation_id: reservationId,
      shipping_cents: String(shippingCents),
    },
    successUrl: site
      ? `${site}/merci.html?paye=1`
      : `${origin}/precommande?b=${encodeURIComponent(slug)}&paye=1`,
    cancelUrl: site
      ? `${site}/?paye=0`
      : `${origin}/precommande?b=${encodeURIComponent(slug)}&paye=0`,
  });
  await db
    .from("art_reservations")
    .update({ stripe_session_id: session.id, status: "Lien de paiement envoyé" })
    .eq("company_id", companyId)
    .eq("id", reservationId);
  return session.url;
}

/** Webhook : paiement réussi → commande « Payé » (carte bancaire). Une précommande devient une commande payée. */
export async function markStripePaid(db: ArtDb, meta: Record<string, string>): Promise<void> {
  const companyId = meta["company_id"];
  if (!companyId) return;
  const today = new Date().toISOString().slice(0, 10);
  if (meta["kind"] === "art_order" && meta["order_id"]) {
    const r = await db
      .from("art_orders")
      .update({ payment_status: "Payé", paid_on: today, payment_method: "Carte bancaire (Stripe)" })
      .eq("company_id", companyId)
      .eq("id", meta["order_id"])
      .neq("payment_status", "Payé");
    if (r.error) throw new Error(r.error.message);
    return;
  }
  if (meta["kind"] === "art_reservation" && meta["reservation_id"]) {
    const { data: res } = await db
      .from("art_reservations")
      .select("*")
      .eq("company_id", companyId)
      .eq("id", meta["reservation_id"])
      .single();
    if (!res) return;
    if (res.order_id) {
      await db
        .from("art_orders")
        .update({
          payment_status: "Payé",
          paid_on: today,
          payment_method: "Carte bancaire (Stripe)",
        })
        .eq("id", res.order_id)
        .neq("payment_status", "Payé");
      return;
    }
    const email = String(res.email ?? "").toLowerCase();
    const found = await db
      .from("art_customers")
      .select("id")
      .eq("company_id", companyId)
      .eq("email", email)
      .maybeSingle();
    let customerId = (found.data as { id?: string } | null)?.id;
    if (!customerId) {
      const created = await db
        .from("art_customers")
        .insert({
          company_id: companyId,
          first_name: res.first_name,
          last_name: res.last_name,
          email,
          phone: res.phone,
          address: res.address,
          city: res.city,
          channel: res.source === "Formulaire" ? "Formulaire" : "Site",
          notes: "Arrivée par une précommande payée en ligne",
        })
        .select("id")
        .single();
      if (created.error) throw new Error(created.error.message);
      customerId = (created.data as { id: string }).id;
    }
    const channel = res.source === "Formulaire" ? "Formulaire" : "Site";
    const { data: main } = await db
      .from("art_products")
      .select("name")
      .eq("id", res.product_id)
      .maybeSingle();
    const mainName = String((main as { name?: string } | null)?.name ?? "");
    // Accessoires payés avec le coffret : réservés dans la même transaction (même horodatage) que la précommande.
    const { data: accs } = await db
      .from("art_reservations")
      .select("id,product_id,quantity")
      .eq("company_id", companyId)
      .eq("email", email)
      .eq("kind", "Précommande")
      .eq("created_at", res.created_at)
      .eq("note", `Accessoire ajouté à ${mainName}`)
      .is("order_id", null);
    const accRows = (accs ?? []) as { id: string; product_id: string; quantity: number | null }[];
    const accProducts = accRows.length
      ? ((
          await db
            .from("art_products")
            .select("id,name,price_ttc")
            .in(
              "id",
              accRows.map((a) => a.product_id),
            )
        ).data ?? [])
      : [];
    const byId = new Map(
      (accProducts as { id: string; name: string; price_ttc: number | null }[]).map((p) => [
        p.id,
        p,
      ]),
    );
    // 1 paiement = 1 commande = 1 facture : les accessoires deviennent des lignes de la commande du coffret.
    const lines = accRows.map((a) => ({
      product_id: a.product_id,
      label: String(byId.get(a.product_id)?.name ?? "Accessoire"),
      quantity: Number(a.quantity ?? 1),
      unit_price: Number(byId.get(a.product_id)?.price_ttc ?? 0),
    }));
    const order = await db
      .from("art_orders")
      .insert({
        company_id: companyId,
        customer_id: customerId,
        product_id: res.product_id,
        quantity: res.quantity ?? 1,
        accessories: res.accessories ?? "",
        lines,
        channel,
        reservation_id: res.id,
        // Port payé avec la précommande : une seule fois par commande.
        shipping_billed: Math.max(0, Number(meta["shipping_cents"] ?? 0)) / 100,
        payment_status: "Payé",
        paid_on: today,
        payment_method: "Carte bancaire (Stripe)",
        notes: [
          res.gift_for ? `Pour : ${String(res.gift_for)}` : "",
          res.message ? String(res.message) : "",
        ]
          .filter(Boolean)
          .join(" · "),
      })
      .select("id")
      .single();
    if (order.error) throw new Error(order.error.message);
    const orderId = (order.data as { id: string }).id;
    // Les réservations des accessoires suivent la commande (elles ne bloquent plus de stock en double).
    if (accRows.length)
      await db
        .from("art_reservations")
        .update({ order_id: orderId, status: "Payée" })
        .eq("company_id", companyId)
        .in(
          "id",
          accRows.map((a) => a.id),
        );
  }
}
