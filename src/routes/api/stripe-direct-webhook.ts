import { createFileRoute } from "@tanstack/react-router";
import { verifyStripeSignature } from "@/lib/billing";
import { directConfig } from "@/lib/artisan-stripe-direct";

/**
 * Artisans & Créateurs — webhook du compte Stripe de l'artisane en « compte direct ».
 * Endpoint ordinaire (pas Connect) créé dans le tableau de bord Stripe de l'artisane, événements
 * checkout.session.completed et checkout.session.async_payment_succeeded ; secret STRIPE_DIRECT_WEBHOOK_SECRET.
 * Paiement réussi → commande « Payé » (n° de facture, livre des recettes, stock vendu).
 */
export async function handleDirectWebhook(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): Promise<Response> {
  const companyId = (env["STRIPE_DIRECT_COMPANY_ID"] ?? "").trim().toLowerCase();
  const cfg = directConfig(env, companyId);
  if (!cfg) return new Response("Webhook non configuré", { status: 500 });
  const payload = await request.text();
  const ok = await verifyStripeSignature(
    payload,
    request.headers.get("stripe-signature"),
    cfg.webhookSecret,
    Math.floor(Date.now() / 1000),
  );
  if (!ok) return new Response("Signature invalide", { status: 400 });
  let event: { id: string; type: string; data: { object: Record<string, unknown> } };
  try {
    event = JSON.parse(payload);
  } catch {
    return new Response("JSON invalide", { status: 400 });
  }
  const wanted = ["checkout.session.completed", "checkout.session.async_payment_succeeded"];
  if (!wanted.includes(event.type)) return new Response("ignoré", { status: 200 });
  const obj = event.data?.object ?? {};
  const meta = (obj["metadata"] ?? {}) as Record<string, string>;
  // Seules les commandes de l'entreprise reliée à cette clé, réellement payées, sont traitées.
  if (
    (meta["kind"] !== "art_order" && meta["kind"] !== "art_reservation") ||
    (meta["company_id"] ?? "").toLowerCase() !== companyId ||
    obj["payment_status"] !== "paid"
  )
    return new Response("ignoré", { status: 200 });

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
  const seen = await db.from("stripe_events").insert({ id: event.id, type: event.type });
  if (seen.error) {
    if (seen.error.code === "23505") return new Response("déjà traité", { status: 200 });
    return new Response("Erreur enregistrement", { status: 500 });
  }
  try {
    const { markStripePaid } = await import("@/lib/artisan-stripe.server");
    await markStripePaid(db as never, meta);
  } catch (e) {
    await db.from("stripe_events").delete().eq("id", event.id);
    console.error("[art-pay-direct]", e);
    return new Response("Erreur", { status: 500 });
  }
  return new Response("ok", { status: 200 });
}

export const Route = createFileRoute("/api/stripe-direct-webhook")({
  server: {
    handlers: {
      POST: ({ request }) => handleDirectWebhook(request),
    },
  },
});
