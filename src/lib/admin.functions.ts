import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { estimateCostEur } from "./admin-cost";
import { RATE_DEFAULTS, RATE_LABELS, RATE_SETS, mergeRateSets, type Rates } from "./payroll";

/** Vrai si l'utilisateur figure dans platform_admins (lecture serveur uniquement). */
async function isAdmin(userId: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await (supabaseAdmin as unknown as SupabaseClient).from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Vérification impossible");
  return Boolean(data);
}

async function requireAdmin(userId: string) {
  if (!(await isAdmin(userId))) throw new Error("Accès réservé à l'administrateur de la plateforme.");
}

export const checkPlatformAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => ({ admin: await isAdmin(context.userId) }));

export const getAdminAiOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as SupabaseClient;
    const [overview, plans] = await Promise.all([
      db.rpc("admin_ai_overview"),
      db.from("ai_plan_quotas").select("plan,monthly_quota,label").order("monthly_quota"),
    ]);
    if (overview.error || plans.error) throw new Error("Données d'administration indisponibles");
    type Row = { company_id: string; name: string; plan: string | null; subscription_status: string | null; quota: number; quota_override: number | null; credits: number; unlimited: boolean; used: number; input_tokens: number; output_tokens: number };
    const companies = (overview.data as Row[]).map((r) => ({
      id: r.company_id, name: r.name, plan: r.plan, status: r.subscription_status,
      quota: r.quota, override: r.quota_override, credits: r.credits, unlimited: r.unlimited,
      used: Number(r.used), inputTokens: Number(r.input_tokens), outputTokens: Number(r.output_tokens),
      costEur: estimateCostEur(Number(r.input_tokens), Number(r.output_tokens)),
    }));
    return { companies, plans: plans.data as Array<{ plan: string; monthly_quota: number; label: string | null }> };
  });

export const setCompanyQuota = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), quota: z.number().int().min(0).max(100000).nullable() }).parse(v))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("companies").update({ ai_quota_override: data.quota } as never).eq("id", data.companyId);
    if (error) throw new Error("Quota non enregistré");
    return { ok: true };
  });

export const setPlanQuota = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ plan: z.string().min(1).max(40), quota: z.number().int().min(0).max(100000) }).parse(v))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as SupabaseClient;
    const { error, data: rows } = await db.from("ai_plan_quotas").update({ monthly_quota: data.quota }).eq("plan", data.plan).select("plan");
    if (error || !rows?.length) throw new Error("Quota de l'offre non enregistré");
    return { ok: true };
  });

// ───────────────────────── Taux de paie (communs à toutes les entreprises) ─────────────────────────
const rateKeys = Object.keys(RATE_DEFAULTS) as (keyof Rates)[];
const rateSetSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-01$/, "La date d'effet doit être le 1er d'un mois."), label: z.string().trim().min(3).max(120), verifiedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sources: z.array(z.string().trim().min(1).max(300)).max(10), rates: z.record(z.string(), z.number().finite()),
}).superRefine((v, ctx) => {
  for (const k of rateKeys) {
    const x = v.rates[k];
    if (typeof x !== "number") { ctx.addIssue({ code: "custom", message: `Taux manquant : ${RATE_LABELS[k].label}.` }); continue; }
    const u = RATE_LABELS[k].unit, max = k === "passMonthly" ? 20000 : k === "smicHourly" ? 40 : k === "hsExoFiscalCap" ? 100000 : u === "%" ? 100 : 100;
    if (x < 0 || x > max) ctx.addIssue({ code: "custom", message: `Valeur hors limites : ${RATE_LABELS[k].label}.` });
  }
});
export const listPayrollRateSets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await (supabaseAdmin as unknown as SupabaseClient).from("payroll_rate_sets").select("effective_from,label,verified_on,sources,rates,updated_at").order("effective_from");
    if (r.error) throw new Error("Taux indisponibles.");
    const rows = (r.data ?? []) as Record<string, unknown>[];
    const merged = mergeRateSets(rows.map((x) => ({ from: String(x["effective_from"]), label: String(x["label"]), verifiedOn: String(x["verified_on"]), sources: Array.isArray(x["sources"]) ? (x["sources"] as unknown[]).map(String) : [], rates: (x["rates"] ?? {}) as Partial<Rates> })));
    const inDb = new Set(rows.map((x) => String(x["effective_from"])));
    return { sets: merged.map((m) => ({ from: m.from, label: m.label, verifiedOn: m.verifiedOn, sources: m.sources, rates: m.r, source: inDb.has(m.from) ? "base" as const : RATE_SETS.some((c) => c.from === m.from) ? "code" as const : "base" as const })) };
  });
export const savePayrollRateSet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => rateSetSchema.parse(v))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const rates = Object.fromEntries(rateKeys.map((k) => [k, data.rates[k]]));
    const r = await (supabaseAdmin as unknown as SupabaseClient).from("payroll_rate_sets").upsert({ effective_from: data.from, label: data.label, verified_on: data.verifiedOn, sources: data.sources, rates, updated_by: context.userId, updated_at: new Date().toISOString() }, { onConflict: "effective_from" });
    if (r.error) throw new Error("Taux non enregistrés.");
    return { ok: true };
  });
export const deletePayrollRateSet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ from: z.string().regex(/^\d{4}-\d{2}-01$/) }).parse(v))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await (supabaseAdmin as unknown as SupabaseClient).from("payroll_rate_sets").delete().eq("effective_from", data.from);
    if (r.error) throw new Error("Suppression impossible.");
    return { ok: true };
  });

// ───────────────────────── Chantiers VIP : quota inclus par offre ─────────────────────────
export const getAdminVipOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { vipOverage, parisMonthStartIso } = await import("./vip-quota");
    const db = supabaseAdmin as unknown as SupabaseClient;
    const [limits, companies, projects] = await Promise.all([
      db.from("vip_plan_limits").select("plan,included_chantiers,extra_price_cents").order("plan"),
      db.from("companies").select("id,name,plan").limit(5000),
      db.from("projects").select("company_id,end_date,vip_activated_at,vip_extra_billed_at,vip_extra_billing_error").eq("vip_required", true).limit(50000),
    ]);
    if (limits.error || companies.error || projects.error) throw new Error("Données VIP indisponibles");
    const lim = new Map((limits.data as Array<{ plan: string; included_chantiers: number; extra_price_cents: number }>).map((l) => [l.plan, l]));
    const monthStart = parisMonthStartIso(new Date()), today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
    const week = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
    type P = { company_id: string; end_date: string | null; vip_activated_at: string | null; vip_extra_billed_at: string | null; vip_extra_billing_error: string | null };
    const rows = (companies.data as Array<{ id: string; name: string; plan: string | null }>).map((c) => {
      const mine = (projects.data as P[]).filter((p) => p.company_id === c.id);
      const l = lim.get(c.plan ?? "essai") ?? { plan: c.plan ?? "essai", included_chantiers: 2, extra_price_cents: 200 };
      const activated = mine.filter((p) => (p.vip_activated_at ?? "") >= monthStart).length;
      const active = mine.filter((p) => !p.end_date || week(p.end_date) >= today).length;
      const o = vipOverage({ activated, included: l.included_chantiers, extraPriceCents: l.extra_price_cents });
      const billed = mine.filter((p) => p.vip_extra_billed_at).length, billingErrors = mine.filter((p) => p.vip_extra_billing_error && !p.vip_extra_billed_at).length;
      return { id: c.id, name: c.name, plan: c.plan ?? "essai", activated, active, included: l.included_chantiers, extra: o.extra, extraCents: o.extraCents, billed, billingErrors };
    }).filter((r) => r.active > 0 || r.activated > 0);
    return { limits: limits.data as Array<{ plan: string; included_chantiers: number; extra_price_cents: number }>, companies: rows, totalExtraCents: rows.reduce((s, r) => s + r.extraCents, 0) };
  });

export const setVipPlanLimit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ plan: z.string().min(1).max(40), included: z.number().int().min(0).max(10000), extraPriceCents: z.number().int().min(0).max(100000) }).parse(v))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as SupabaseClient;
    const { error, data: rows } = await db.from("vip_plan_limits").update({ included_chantiers: data.included, extra_price_cents: data.extraPriceCents }).eq("plan", data.plan).select("plan");
    if (error || !rows?.length) throw new Error("Réglage non enregistré");
    return { ok: true };
  });

/** Entreprises et état du verrouillage de leurs informations (identité, assurances, fiscalité, facturation). */
export const listProfileLocks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin as unknown as SupabaseClient).from("companies").select("id,name,siret,email,profile_locked_at,sender_locked_at").order("name");
    if (error) throw new Error("Liste indisponible");
    return (data as { id: string; name: string; siret: string; email: string; profile_locked_at: string | null; sender_locked_at: string | null }[]).map((c) => ({ id: c.id, name: c.name, siret: c.siret, email: c.email, lockedAt: c.profile_locked_at, senderLockedAt: c.sender_locked_at }));
  });

/** Déverrouille (sur présentation d'un justificatif) ou reverrouille les informations d'une entreprise. Réservé à l'administrateur de la plateforme. */
export const setProfileLock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), locked: z.boolean(), target: z.enum(["profile", "sender"]).default("profile") }).parse(v))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString(), k = data.target === "sender" ? "sender" : "profile";
    const patch = data.locked ? { [`${k}_locked_at`]: now, [`${k}_locked_by`]: context.userId } : { [`${k}_locked_at`]: null, [`${k}_locked_by`]: null };
    const { error } = await supabaseAdmin.from("companies").update(patch as never).eq("id", data.companyId);
    if (error) throw new Error("Verrouillage non modifié");
    return { ok: true };
  });
