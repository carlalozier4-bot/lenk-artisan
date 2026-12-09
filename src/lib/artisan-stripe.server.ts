import type { ArtDb } from "./artisan-persist";

/**
 * Paiement par carte des commandes et précommandes (Stripe Connect Standard : l'argent arrive directement
 * sur le compte Stripe de l'artisane). Le webhook Connect marque la commande « Payé » : n° de facture,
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

export async function stripeReady(db: ArtDb, companyId: string): Promise<string | null> {
  const s = await settingsOf(db, companyId);
  return s.stripe_account_id && s.stripe_charges_enabled ? s.stripe_account_id : null;
}

/** Lien de paiement Stripe pour une commande non payée. */
export async function orderCheckout(
  db: ArtDb,
  companyId: string,
  orderId: string,
  origin: string,
): Promise<string> {
  const account = await stripeReady(db, companyId);
  if (!account)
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
    account,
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
  const account = await stripeReady(db, companyId);
  if (!account) return null;
  const { data: st } = await db
    .from("art_settings")
    .select("stripe_pay_after_preorder")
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
  const items = [
    {
      name: String((p as { name?: string }).name),
      amountCents: cents(price),
      quantity: Number(r.quantity ?? 1),
    },
  ];
  // Accessoires ajoutés : précommandes de 1 rattachées, créées juste avant par la base.
  const acc = String(r.accessories ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  for (const name of acc) {
    const { data: ap } = await db
      .from("art_products")
      .select("name,price_ttc")
      .eq("company_id", companyId)
      .eq("name", name)
      .maybeSingle();
    const ac = Number((ap as { price_ttc?: number } | null)?.price_ttc ?? 0);
    if (ac > 0) items.push({ name, amountCents: cents(ac), quantity: 1 });
  }
  const { createArtisanCheckout } = await import("./stripe.server");
  const session = await createArtisanCheckout({
    account,
    email: String(r.email ?? ""),
    items,
    metadata: { kind: "art_reservation", company_id: companyId, reservation_id: reservationId },
    successUrl: site ? `${site}/merci.html?paye=1` : `${origin}/precommande?b=${encodeURIComponent(slug)}&paye=1`,
    cancelUrl: site ? `${site}/?paye=0` : `${origin}/precommande?b=${encodeURIComponent(slug)}&paye=0`,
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
    const paid = {
      payment_status: "Payé",
      paid_on: today,
      payment_method: "Carte bancaire (Stripe)",
    };
    const order = await db.from("art_orders").insert({
      company_id: companyId,
      customer_id: customerId,
      product_id: res.product_id,
      quantity: res.quantity ?? 1,
      accessories: res.accessories ?? "",
      channel,
      reservation_id: res.id,
      ...paid,
      notes: [
        res.gift_for ? `Pour : ${String(res.gift_for)}` : "",
        res.message ? String(res.message) : "",
      ]
        .filter(Boolean)
        .join(" · "),
    });
    if (order.error) throw new Error(order.error.message);
    // Chaque accessoire payé avec le coffret devient sa propre commande payée : montant facturé = montant encaissé.
    const { data: main } = await db
      .from("art_products")
      .select("name")
      .eq("id", res.product_id)
      .maybeSingle();
    const { data: accs } = await db
      .from("art_reservations")
      .select("id,product_id")
      .eq("company_id", companyId)
      .eq("email", email)
      .eq("kind", "Précommande")
      .in("status", ["Nouvelle", "Lien de paiement envoyé"])
      .eq("note", `Accessoire ajouté à ${String((main as { name?: string } | null)?.name ?? "")}`)
      .is("order_id", null);
    for (const a of (accs ?? []) as { id: string; product_id: string }[]) {
      await db
        .from("art_orders")
        .insert({
          company_id: companyId,
          customer_id: customerId,
          product_id: a.product_id,
          quantity: 1,
          channel,
          reservation_id: a.id,
          ...paid,
          notes: `Accessoire de la précommande ${String((main as { name?: string } | null)?.name ?? "")}`,
        });
    }
  }
}
