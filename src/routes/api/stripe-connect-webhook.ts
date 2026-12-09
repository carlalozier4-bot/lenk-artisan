import { createFileRoute } from "@tanstack/react-router";
import { verifyStripeSignature } from "@/lib/billing";
import { nextPaidUntil } from "@/lib/owner-pricing";

/**
 * Événements des comptes Stripe des agences (endpoint Stripe de type « Connect », secret STRIPE_CONNECT_WEBHOOK_SECRET).
 * - checkout.session.completed / async_payment_succeeded : un propriétaire a payé son accès → accès ouvert un an, sans action de l'agence.
 * - account.updated : suit la capacité d'encaissement du compte de l'agence.
 */
export const Route = createFileRoute("/api/stripe-connect-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["STRIPE_CONNECT_WEBHOOK_SECRET"];
        if (!secret) return new Response("Webhook non configuré", { status: 500 });
        const payload = await request.text();
        const ok = await verifyStripeSignature(
          payload,
          request.headers.get("stripe-signature"),
          secret,
          Math.floor(Date.now() / 1000),
        );
        if (!ok) return new Response("Signature invalide", { status: 400 });
        const event = JSON.parse(payload) as {
          id: string;
          type: string;
          account?: string;
          data: { object: Record<string, unknown> };
        };
        const wanted = [
          "checkout.session.completed",
          "checkout.session.async_payment_succeeded",
          "account.updated",
        ];
        if (!wanted.includes(event.type) || !event.account)
          return new Response("ignoré", { status: 200 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
        const seen = await db.from("stripe_events").insert({ id: event.id, type: event.type });
        if (seen.error) {
          if (seen.error.code === "23505") return new Response("déjà traité", { status: 200 });
          return new Response("Erreur enregistrement", { status: 500 });
        }
        const release = () => db.from("stripe_events").delete().eq("id", event.id);
        const obj = event.data.object;

        if (event.type === "account.updated") {
          // Artisans & Créateurs : capacité d'encaissement du compte Stripe de l'artisane.
          await db.from("art_settings").update({ stripe_charges_enabled: obj["charges_enabled"] === true }).eq("stripe_account_id", event.account);
          const r = await db
            .from("immo_owner_billing")
            .update({ stripe_charges_enabled: obj["charges_enabled"] === true })
            .eq("stripe_account_id", event.account);
          if (r.error) {
            await release();
            return new Response("Erreur mise à jour", { status: 500 });
          }
          return new Response("ok", { status: 200 });
        }

        const meta = (obj["metadata"] ?? {}) as Record<string, string>;
        // Artisans & Créateurs : commande ou précommande payée par carte sur le compte de l'artisane.
        if ((meta["kind"] === "art_order" || meta["kind"] === "art_reservation") && obj["payment_status"] === "paid") {
          const own = await db.from("art_settings").select("stripe_account_id").eq("company_id", meta["company_id"] ?? "").maybeSingle();
          if ((own.data as { stripe_account_id?: string } | null)?.stripe_account_id !== event.account) return new Response("ignoré", { status: 200 });
          try {
            const { markStripePaid } = await import("@/lib/artisan-stripe.server");
            await markStripePaid(db as never, meta);
          } catch (e) {
            await release();
            console.error("[art-pay]", e);
            return new Response("Erreur", { status: 500 });
          }
          return new Response("ok", { status: 200 });
        }
        if (meta["kind"] !== "owner_access" || obj["payment_status"] !== "paid")
          return new Response("ignoré", { status: 200 });
        const bill = (
          await db
            .from("immo_owner_billing")
            .select("stripe_account_id,price_cents")
            .eq("company_id", meta["company_id"] ?? "")
            .maybeSingle()
        ).data as { stripe_account_id: string | null; price_cents: number } | null;
        // Le compte qui a encaissé doit être celui de l'agence, et le montant celui du tarif : sinon on n'ouvre rien.
        if (
          !bill ||
          bill.stripe_account_id !== event.account ||
          obj["amount_total"] !== bill.price_cents
        ) {
          console.error("[owner-pay] paiement non rapproché", event.id);
          return new Response("ignoré", { status: 200 });
        }
        const acc = (
          await db
            .from("immo_owner_accounts")
            .select("paid_until")
            .eq("company_id", meta["company_id"] ?? "")
            .eq("owner_name", meta["owner_name"] ?? "")
            .eq("user_id", meta["user_id"] ?? "")
            .maybeSingle()
        ).data as { paid_until: string | null } | null;
        if (!acc) return new Response("compte introuvable", { status: 200 });
        const done = await db
          .from("immo_owner_accounts")
          .update({
            paid_until: nextPaidUntil(acc.paid_until),
            payment_claimed_at: null,
            paid_via: "stripe",
          })
          .eq("company_id", meta["company_id"] ?? "")
          .eq("owner_name", meta["owner_name"] ?? "")
          .eq("user_id", meta["user_id"] ?? "");
        if (done.error) {
          await release();
          return new Response("Erreur mise à jour", { status: 500 });
        }
        const { logOwnerAccess } = await import("@/lib/owner-protection.server");
        await logOwnerAccess(db, {
          companyId: meta["company_id"] ?? "",
          ownerName: meta["owner_name"] ?? "",
          action: "paiement_stripe",
          detail: { amount: obj["amount_total"] },
        });
        return new Response("ok", { status: 200 });
      },
    },
  },
});
