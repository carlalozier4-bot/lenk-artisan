import { createFileRoute } from "@tanstack/react-router";
import { effectOfEvent, verifyStripeSignature } from "@/lib/billing";

export const Route = createFileRoute("/api/stripe-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["STRIPE_WEBHOOK_SECRET"];
        if (!secret) return new Response("Webhook non configuré", { status: 500 });
        // Corps brut indispensable : la signature porte sur les octets exacts reçus.
        const payload = await request.text();
        const ok = await verifyStripeSignature(payload, request.headers.get("stripe-signature"), secret, Math.floor(Date.now() / 1000));
        if (!ok) return new Response("Signature invalide", { status: 400 });

        const event = JSON.parse(payload) as { id: string; type: string; created: number; data: { object: Record<string, unknown> } };
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        // Idempotence : si l'événement est déjà enregistré, on répond 200 sans rien refaire.
        const seen = await supabaseAdmin.from("stripe_events").insert({ id: event.id, type: event.type });
        if (seen.error) {
          if (seen.error.code === "23505") return new Response("déjà traité", { status: 200 });
          return new Response("Erreur enregistrement", { status: 500 });
        }

        const effect = effectOfEvent(event);
        if (effect.kind === "ignore") return new Response("ignoré", { status: 200 });

        if (effect.kind === "tool_credits") {
          const granted = await (supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient).rpc("tool_grant", { _company: effect.companyId, _tool: effect.tool, _credits: effect.credits, _pack: effect.pack, _session: effect.sessionId });
          if (granted.error) {
            await supabaseAdmin.from("stripe_events").delete().eq("id", event.id);
            return new Response("Erreur ajout de crédits", { status: 500 });
          }
          return new Response("ok", { status: 200 });
        }

        if (effect.kind === "analysis_credits") {
          const granted = await (supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient).rpc("grant_analysis_credits", { _company: effect.companyId, _credits: effect.credits, _pack: effect.pack, _session: effect.sessionId });
          if (granted.error) {
            await supabaseAdmin.from("stripe_events").delete().eq("id", event.id);
            return new Response("Erreur ajout d'analyses", { status: 500 });
          }
          return new Response("ok", { status: 200 });
        }

        if (effect.kind === "import_credits") {
          const granted = await (supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient).rpc("grant_import_credits", { _company: effect.companyId, _credits: effect.credits, _pack: effect.pack, _session: effect.sessionId });
          if (granted.error) {
            await supabaseAdmin.from("stripe_events").delete().eq("id", event.id);
            return new Response("Erreur ajout d'import", { status: 500 });
          }
          return new Response("ok", { status: 200 });
        }

        if (effect.kind === "voice_order") {
          const applied = await (supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient).rpc("voice_apply_order", { _order: effect.orderId, _company: effect.companyId, _session: effect.sessionId, _paid_cents: effect.paidCents });
          if (applied.error) {
            await supabaseAdmin.from("stripe_events").delete().eq("id", event.id);
            return new Response("Erreur ajout de commandes vocales", { status: 500 });
          }
          if (applied.data === "amount_mismatch" || applied.data === "unknown") console.error("[voice] commande non créditée", effect.orderId, applied.data);
          return new Response("ok", { status: 200 });
        }

        if (effect.kind === "vip_credits") {
          const granted = await (supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient).rpc("grant_vip_credits", { _company: effect.companyId, _credits: effect.credits, _pack: effect.pack, _session: effect.sessionId });
          if (granted.error) {
            await supabaseAdmin.from("stripe_events").delete().eq("id", event.id);
            return new Response("Erreur ajout de chantiers VIP", { status: 500 });
          }
          return new Response("ok", { status: 200 });
        }

        if (effect.kind === "chat_credits") {
          const granted = await (supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient).rpc("grant_chat_credits", { _company: effect.companyId, _credits: effect.credits, _pack: effect.pack, _session: effect.sessionId });
          if (granted.error) {
            await supabaseAdmin.from("stripe_events").delete().eq("id", event.id);
            return new Response("Erreur ajout de messages", { status: 500 });
          }
          return new Response("ok", { status: 200 });
        }

        if (effect.kind === "fiscal_credits") {
          const granted = await (supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient).rpc("grant_fiscal_credits", { _company: effect.companyId, _credits: effect.credits, _pack: effect.pack, _session: effect.sessionId });
          if (granted.error) {
            await supabaseAdmin.from("stripe_events").delete().eq("id", event.id);
            return new Response("Erreur ajout de questions fiscales", { status: 500 });
          }
          return new Response("ok", { status: 200 });
        }

        if (effect.kind === "credits") {
          const granted = await (supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient).rpc("grant_ai_credits", { _company: effect.companyId, _credits: effect.credits, _pack: effect.pack, _session: effect.sessionId });
          if (granted.error) {
            await supabaseAdmin.from("stripe_events").delete().eq("id", event.id);
            return new Response("Erreur ajout de crédits", { status: 500 });
          }
          return new Response("ok", { status: 200 });
        }

        const untyped = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
        if (effect.kind === "unlimited-start") {
          const started = await untyped.from("companies").update({ ai_unlimited: true, ai_unlimited_subscription_id: effect.subscriptionId, stripe_customer_id: effect.customerId }).eq("id", effect.companyId).select("id");
          if (started.error) {
            await supabaseAdmin.from("stripe_events").delete().eq("id", event.id);
            return new Response("Erreur activation illimitée", { status: 500 });
          }
          return new Response("ok", { status: 200 });
        }
        // Événement d'abonnement : s'il concerne l'option « illimitée », il ne touche pas à l'accès au logiciel.
        if (effect.kind === "by-customer" && effect.subscriptionId) {
          const owner = await untyped.from("companies").select("id").eq("stripe_customer_id", effect.customerId).eq("ai_unlimited_subscription_id", effect.subscriptionId).maybeSingle();
          if (owner.data) {
            const status = effect.patch.subscription_status;
            const patch = status === "active" ? { ai_unlimited: true } : status === "canceled" ? { ai_unlimited: false, ai_unlimited_subscription_id: null } : { ai_unlimited: false };
            const done = await untyped.from("companies").update(patch).eq("id", (owner.data as { id: string }).id);
            if (done.error) {
              await supabaseAdmin.from("stripe_events").delete().eq("id", event.id);
              return new Response("Erreur mise à jour illimitée", { status: 500 });
            }
            return new Response("ok", { status: 200 });
          }
        }

        const query = supabaseAdmin.from("companies").update(effect.patch);
        const result = effect.kind === "by-company"
          ? await query.eq("id", effect.companyId).select("id")
          : await query.eq("stripe_customer_id", effect.customerId).select("id");
        if (result.error) {
          // On libère l'événement pour que Stripe puisse le rejouer.
          await supabaseAdmin.from("stripe_events").delete().eq("id", event.id);
          return new Response("Erreur mise à jour", { status: 500 });
        }
        if ((result.data ?? []).length === 0) console.error(`[stripe] aucune entreprise pour l'événement ${event.id} (${event.type})`);
        if (effect.kind === "by-company" && effect.welcome) {
          // Lectures offertes une seule fois (idempotent : une ligne par session de paiement).
          const gift = await untyped.rpc("grant_ai_credits", { _company: effect.companyId, _credits: effect.welcome.credits, _pack: "welcome", _session: effect.welcome.sessionId });
          if (gift.error) console.error("[stripe] lectures offertes non créditées", gift.error.message);
        }
        if (effect.kind === "by-company" && effect.schedule) {
          try {
            const { applyFeeSchedule } = await import("@/lib/stripe.server");
            await applyFeeSchedule(effect.schedule.subscriptionId, effect.schedule.plan, effect.schedule.split, effect.schedule.profile);
          } catch (e) {
            // On libère l'événement : Stripe le rejouera (la mise à jour de l'entreprise est idempotente).
            console.error("[stripe] échéancier 3 fois non posé", e instanceof Error ? e.message : e);
            await supabaseAdmin.from("stripe_events").delete().eq("id", event.id);
            return new Response("Erreur échéancier", { status: 500 });
          }
        }
        return new Response("ok", { status: 200 });
      },
    },
  },
});
