import type { SupabaseClient } from "@supabase/supabase-js";
import { AI_TOOL_DEFS, packOf, shouldAutoRechargeAi, type AiToolKey } from "./ai-tools";

type Cfg = { enabled: boolean; threshold: number; pack: string; monthly_cap_cents: number; consent_at: string | null };

/** La carte doit être mise de côté chez Stripe dès qu'un rachat automatique est actif (sinon il n'y aurait rien à prélever). */
export async function wantsSavedCard(svc: SupabaseClient, companyId: string): Promise<boolean> {
  try {
    const r = await svc.from("ai_autorecharge").select("tool").eq("company_id", companyId).eq("enabled", true).limit(1);
    return ((r.data ?? []) as unknown[]).length > 0;
  } catch { return false; }
}

/**
 * Rachat automatique d'un outil IA : si le solde de crédits achetés passe sous le seuil choisi par le dirigeant, un pack est racheté sur sa carte enregistrée
 * (accord explicite + plafond mensuel). Renvoie true si des crédits ont été ajoutés. Ne lève jamais : l'action de l'utilisateur ne doit pas échouer à cause d'un paiement.
 * Un échec met ce rachat en pause (visible par le dirigeant) ; la clé d'idempotence Stripe et l'attribution idempotente des crédits évitent tout double prélèvement.
 */
export async function maybeAutoRechargeAi(svc: SupabaseClient, companyId: string, tool: AiToolKey): Promise<boolean> {
  try {
    const def = AI_TOOL_DEFS[tool];
    const cfgRow = await svc.from("ai_autorecharge").select("enabled,threshold,pack,monthly_cap_cents,consent_at").eq("company_id", companyId).eq("tool", tool).maybeSingle();
    const cfg = cfgRow.data as Cfg | null;
    if (!cfg?.enabled || !cfg.consent_at) return false;
    const pack = packOf(tool, cfg.pack);
    if (!pack) return false;
    const bal = await svc.from("companies").select(`${def.column},stripe_customer_id`).eq("id", companyId).maybeSingle();
    const row = bal.data as unknown as Record<string, number | string | null> | null;
    const balance = Number(row?.[def.column] ?? 0);
    const since = new Date(); since.setUTCDate(1); since.setUTCHours(0, 0, 0, 0);
    const spent = await svc.from("ai_auto_orders").select("amount_cents").eq("company_id", companyId).eq("tool", tool).eq("status", "paid").gte("created_at", since.toISOString());
    const spentCents = ((spent.data ?? []) as { amount_cents: number }[]).reduce((s, r) => s + r.amount_cents, 0);
    if (!shouldAutoRechargeAi({ enabled: cfg.enabled, threshold: cfg.threshold, pack: cfg.pack, monthlyCapCents: cfg.monthly_cap_cents, consent: Boolean(cfg.consent_at) }, tool, balance, spentCents)) return false;
    // Un seul rachat en cours à la fois pour cet outil.
    const recent = new Date(Date.now() - 10 * 60_000).toISOString();
    const pend = await svc.from("ai_auto_orders").select("id").eq("company_id", companyId).eq("tool", tool).eq("status", "pending").gte("created_at", recent).limit(1);
    if (((pend.data ?? []) as unknown[]).length > 0) return false;
    const order = await svc.from("ai_auto_orders").insert({ company_id: companyId, tool, pack: pack.key, credits: pack.credits, amount_cents: pack.amount }).select("id").maybeSingle();
    const orderId = (order.data as { id: string } | null)?.id;
    if (order.error || !orderId) return false;
    const pause = async (message: string, status: "failed" | "to_check") => {
      await svc.from("ai_auto_orders").update({ status }).eq("id", orderId);
      await svc.from("ai_autorecharge").update({ enabled: false, last_error: message.slice(0, 300), updated_at: new Date().toISOString() }).eq("company_id", companyId).eq("tool", tool);
    };
    const customerId = row?.["stripe_customer_id"] as string | null | undefined;
    let paid: { id: string; amount: number };
    try {
      if (!customerId) throw new Error("Aucune carte enregistrée : faites un achat pour enregistrer votre carte.");
      const { chargeOffSession } = await import("./stripe.server");
      paid = await chargeOffSession({ customerId, amount: pack.amount, key: `ai-auto-${orderId}`, label: `Rachat automatique : ${pack.label} (${def.unit})`, metadata: { kind: "ai_credits_auto", tool, order: orderId, company_id: companyId } });
    } catch (err) {
      await pause(err instanceof Error ? err.message : "Rachat automatique impossible", "failed");
      return false;
    }
    if (paid.amount !== pack.amount) { await pause("Montant prélevé différent du pack : contactez le support.", "to_check"); return false; }
    const granted = await svc.rpc(def.grantRpc, { _company: companyId, _credits: pack.credits, _pack: `auto_${pack.key}`, _session: paid.id });
    if (granted.error) { await pause("Paiement reçu mais crédits non ajoutés : contactez le support.", "to_check"); return false; }
    await svc.from("ai_auto_orders").update({ status: "paid", stripe_payment_intent: paid.id }).eq("id", orderId);
    return true;
  } catch { return false; }
}
