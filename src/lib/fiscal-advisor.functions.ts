import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buildFiscalProfile, fiscalSystemPrompt, FISCAL_DISCLAIMER, FISCAL_SOURCES } from "./fiscal-advisor";
import { FISCAL_PACKS, isFiscalPackKey } from "./billing";

const turn = z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1).max(3000) });
const NO_QUOTA = "Vous avez utilisé vos 3 questions offertes du mois. Achetez des questions pour continuer à consulter le conseiller fiscal.";

/** Questions offertes utilisées ce mois-ci et crédits achetés restants. */
export const getFiscalAdvisorStatus = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const r = await (context.supabase as unknown as SupabaseClient).rpc("fiscal_status", { _company: data.companyId });
  const v = r.data as { used?: unknown; free?: unknown; credits?: unknown } | null;
  if (r.error || !v || typeof v.used !== "number" || typeof v.free !== "number") throw new Error("Suivi des questions indisponible");
  return { used: v.used, free: v.free, credits: typeof v.credits === "number" ? v.credits : 0 };
});

/** Conseiller fiscal : répond à partir du profil réel de l'entreprise. Une question = une des 3 questions offertes du mois, sinon un crédit acheté (rendu si l'analyse échoue). */
export const askFiscalAdvisor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), question: z.string().trim().min(3, "Posez votre question").max(1000), history: z.array(turn).max(6).default([]) }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const year = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric" }).format(new Date()));
    const [co, inv, exp] = await Promise.all([
      db.from("companies").select("legal_form,tax_regime,tva_regime,micro_activity,micro_services_share,acre,urssaf_rate,liberatory_tax,trades,has_employees,dirigeant_status,dirigeant_pay,tva_periodicity,tva_regime_since").eq("id", data.companyId).eq("owner_id", context.userId).maybeSingle(),
      db.from("invoices").select("total_ht,issue_date,status").eq("company_id", data.companyId).gte("issue_date", `${year}-01-01`).limit(5000),
      db.from("expenses").select("amount_ht,category,spent_on").eq("company_id", data.companyId).gte("spent_on", `${year}-01-01`).limit(5000),
    ]);
    if (co.error || !co.data) throw new Error("Seul le dirigeant peut consulter le conseiller fiscal.");
    if (inv.error || exp.error) throw new Error("Vos chiffres de l’année n’ont pas pu être lus.");
    const profile = buildFiscalProfile({ company: co.data as never, invoices: (inv.data ?? []) as never, expenses: (exp.data ?? []) as never, year });
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());

    // Autorisation atomique côté base : question offerte du mois, sinon un crédit acheté.
    const auth = await db.rpc("fiscal_authorize", { _company: data.companyId });
    const a = auth.data as { allowed?: unknown; consumed_credit?: unknown } | null;
    if (auth.error || !a) throw new Error("Suivi des questions indisponible");
    if (a.allowed !== true) throw new Error(NO_QUOTA);
    const usedCredit = a.consumed_credit === true;
    try {
      const { askClaude } = await import("@/lib/ai.server");
      const answer = await askClaude({
        supabase: context.supabase as never, companyId: data.companyId, kind: "assistant_fiscal", system: fiscalSystemPrompt(profile, today),
        content: JSON.stringify({ conversation: data.history, question: data.question }), maxTokens: 1000, quota: "none", webSearch: { domains: FISCAL_SOURCES, maxUses: 2 },
      });
      return { answer: `${String(answer).trim()}\n\n${FISCAL_DISCLAIMER}` };
    } catch (e) {
      if (usedCredit) { try { const { supabaseAdmin } = await import("@/integrations/supabase/client.server"); await (supabaseAdmin as unknown as SupabaseClient).rpc("fiscal_refund_credit", { _company: data.companyId }); } catch { /* le support peut rendre le crédit */ } }
      throw e;
    }
  });

function siteOrigin(): string {
  const host = getRequestHeader("x-forwarded-host") ?? getRequestHeader("host");
  const proto = getRequestHeader("x-forwarded-proto") ?? "https";
  if (!host) throw new Error("Adresse du site introuvable");
  return `${proto}://${host}`;
}

/** Achat de questions pour le conseiller fiscal : paiement unique Stripe, crédité par le webhook. */
export const startFiscalCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ pack: z.string().refine(isFiscalPackKey) }).parse(v))
  .handler(async ({ data, context }) => {
    const { createFiscalPackCheckoutSession, createCustomer } = await import("./stripe.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: company, error } = await context.supabase.from("companies").select("id,name,email,stripe_customer_id").eq("owner_id", context.userId).maybeSingle();
    if (error || !company) throw new Error("Créez d'abord votre entreprise dans Paramètres.");
    let customerId = company.stripe_customer_id;
    if (!customerId) {
      customerId = (await createCustomer({ companyId: company.id, email: company.email, name: company.name })).id;
      const saved = await supabaseAdmin.from("companies").update({ stripe_customer_id: customerId }).eq("id", company.id);
      if (saved.error) throw new Error("Client de paiement non enregistré");
    }
    const session = await createFiscalPackCheckoutSession({ pack: data.pack as keyof typeof FISCAL_PACKS, companyId: company.id, customerId, origin: siteOrigin() });
    return { url: session.url };
  });
