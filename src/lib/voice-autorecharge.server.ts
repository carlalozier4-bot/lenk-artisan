import type { SupabaseClient } from "@supabase/supabase-js";
import { VOICE_PACKS, shouldAutoRecharge, type VoiceCommand, type VoicePackKey } from "./voice";

type Cfg = { enabled: boolean; threshold: number; pack: VoicePackKey; commands: string[]; monthly_cap_cents: number; consent_at: string | null };

/**
 * Rachat automatique : après une commande payée avec un crédit, si le solde de la personne passe sous le seuil choisi par le dirigeant,
 * un pack est racheté sur la carte enregistrée chez Stripe (le dirigeant a donné son accord et fixé un plafond mensuel).
 * Ne lève jamais d'erreur : la dictée de l'utilisateur ne doit pas échouer à cause d'un paiement. Un échec met le rachat en pause et le signale au dirigeant.
 */
export async function maybeAutoRecharge(svc: SupabaseClient, companyId: string, command: VoiceCommand, userId: string | undefined, source: "free" | "personal" | "company") {
  try {
    if (source === "free") return;
    const cfgRow = await svc.from("voice_autorecharge").select("enabled,threshold,pack,commands,monthly_cap_cents,consent_at").eq("company_id", companyId).maybeSingle();
    const cfg = cfgRow.data as Cfg | null;
    if (!cfg?.enabled || !cfg.consent_at) return;
    const holder = source === "personal" && userId ? userId : null;
    const bal = holder
      ? await svc.from("voice_user_credits").select("credits").eq("company_id", companyId).eq("user_id", holder).eq("command", command).maybeSingle()
      : await svc.from("voice_credits").select("credits").eq("company_id", companyId).eq("command", command).maybeSingle();
    const balance = (bal.data as { credits: number } | null)?.credits ?? 0;
    const since = new Date(); since.setUTCDate(1); since.setUTCHours(0, 0, 0, 0);
    const spent = await svc.from("voice_orders").select("amount_cents").eq("company_id", companyId).eq("auto", true).eq("status", "paid").gte("created_at", since.toISOString());
    const spentCents = ((spent.data ?? []) as { amount_cents: number }[]).reduce((s, r) => s + r.amount_cents, 0);
    if (!shouldAutoRecharge({ enabled: cfg.enabled, threshold: cfg.threshold, pack: cfg.pack, commands: cfg.commands, monthlyCapCents: cfg.monthly_cap_cents }, command, balance, spentCents)) return;
    // Un seul rachat en cours à la fois pour ce bénéficiaire et cette commande.
    const recent = new Date(Date.now() - 10 * 60_000).toISOString();
    const pend = await svc.from("voice_orders").select("id,items").eq("company_id", companyId).eq("auto", true).eq("status", "pending").gte("created_at", recent);
    const dup = ((pend.data ?? []) as { items: Array<{ userId: string | null; command: string }> }[]).some((o) => o.items.some((i) => i.userId === holder && i.command === command));
    if (dup) return;
    const pack = VOICE_PACKS[cfg.pack];
    const order = await svc.from("voice_orders").insert({ company_id: companyId, created_by: userId ?? companyId, items: [{ userId: holder, command, credits: pack.credits }], amount_cents: pack.amount, auto: true }).select("id").single();
    const orderId = (order.data as { id: string } | null)?.id;
    if (order.error || !orderId) return;
    const { chargeVoiceOffSession } = await import("./stripe.server");
    const company = await svc.from("companies").select("stripe_customer_id").eq("id", companyId).maybeSingle();
    const customerId = (company.data as { stripe_customer_id: string | null } | null)?.stripe_customer_id;
    try {
      if (!customerId) throw new Error("Aucune carte enregistrée : faites un achat de commandes pour enregistrer votre carte.");
      const paid = await chargeVoiceOffSession({ customerId, amount: pack.amount, orderId, companyId, label: `Rachat automatique : pack ${pack.credits} commandes vocales` });
      const applied = await svc.rpc("voice_apply_order", { _order: orderId, _company: companyId, _session: paid.id, _paid_cents: paid.amount });
      if (applied.error) throw new Error("Paiement reçu mais crédit non ajouté : contactez le support.");
    } catch (err) {
      await svc.from("voice_orders").update({ status: "failed" }).eq("id", orderId);
      await svc.from("voice_autorecharge").update({ enabled: false, last_error: err instanceof Error ? err.message.slice(0, 300) : "Rachat automatique impossible", updated_at: new Date().toISOString() }).eq("company_id", companyId);
    }
  } catch { /* jamais bloquant pour l'utilisateur */ }
}
