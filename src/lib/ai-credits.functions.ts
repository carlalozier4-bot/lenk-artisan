import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "./team.server";
import { AI_TOOL_KEYS, aiAutoRechargeSchema, defaultAiAutoRecharge, type AiAutoRecharge, type AiToolKey } from "./ai-tools";

async function ownerCompany(context: { supabase: unknown; userId: string }) {
  const r = await (context.supabase as SupabaseClient).from("companies").select("id,stripe_customer_id").eq("owner_id", context.userId).maybeSingle();
  if (!r.data) throw new Error("Réservé au dirigeant de l’entreprise.");
  return r.data as { id: string; stripe_customer_id: string | null };
}

type Row = { tool: AiToolKey; enabled: boolean; threshold: number; pack: string; monthly_cap_cents: number; consent_at: string | null; last_error: string };

/** Rachat automatique de chaque outil IA : réglages, dépense automatique du mois, dernière erreur. Réservé au dirigeant (les autres reçoivent une erreur : pas de boutons d'achat). */
export const getAiAutoRecharge = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const company = await ownerCompany(context);
    const svc = await admin();
    const since = new Date(); since.setUTCDate(1); since.setUTCHours(0, 0, 0, 0);
    const [cfg, spent] = await Promise.all([
      svc.from("ai_autorecharge").select("tool,enabled,threshold,pack,monthly_cap_cents,consent_at,last_error").eq("company_id", company.id),
      svc.from("ai_auto_orders").select("tool,amount_cents").eq("company_id", company.id).eq("status", "paid").gte("created_at", since.toISOString()),
    ]);
    const rows = (cfg.data ?? []) as Row[];
    const orders = (spent.data ?? []) as { tool: AiToolKey; amount_cents: number }[];
    let hasCard: boolean | null = null;
    if (company.stripe_customer_id) { const { hasSavedCard } = await import("./stripe.server"); hasCard = await hasSavedCard(company.stripe_customer_id); } else hasCard = false;
    const tools = {} as Record<AiToolKey, { settings: AiAutoRecharge; lastError: string; spentCents: number }>;
    for (const t of AI_TOOL_KEYS) {
      const r = rows.find((x) => x.tool === t);
      tools[t] = {
        settings: r ? { tool: t, enabled: r.enabled, threshold: r.threshold, pack: r.pack, monthlyCapCents: r.monthly_cap_cents, consent: Boolean(r.consent_at) } : defaultAiAutoRecharge(t),
        lastError: r?.last_error ?? "",
        spentCents: orders.filter((o) => o.tool === t).reduce((s, o) => s + o.amount_cents, 0),
      };
    }
    return { tools, hasCard };
  });

/** Active, modifie ou coupe le rachat automatique d'un outil. L'activation exige l'accord explicite du dirigeant. */
export const saveAiAutoRecharge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => aiAutoRechargeSchema.parse(v))
  .handler(async ({ data, context }) => {
    const company = await ownerCompany(context);
    if (data.enabled && !data.consent) throw new Error("Cochez votre accord au prélèvement automatique pour activer le rachat.");
    const svc = await admin();
    const prev = await svc.from("ai_autorecharge").select("consent_at").eq("company_id", company.id).eq("tool", data.tool).maybeSingle();
    const before = (prev.data as { consent_at: string | null } | null)?.consent_at ?? null;
    // Le consentement est daté à l'activation ; couper le rachat le retire (il faudra le redonner).
    const consentAt = data.enabled ? (before ?? new Date().toISOString()) : null;
    const saved = await svc.from("ai_autorecharge").upsert({
      company_id: company.id, tool: data.tool, enabled: data.enabled, threshold: data.threshold, pack: data.pack, monthly_cap_cents: data.monthlyCapCents,
      consent_at: consentAt, consent_by: data.enabled ? context.userId : null, last_error: "", updated_at: new Date().toISOString(),
    }, { onConflict: "company_id,tool" });
    if (saved.error) throw new Error("Réglages non enregistrés.");
    return { ok: true };
  });
