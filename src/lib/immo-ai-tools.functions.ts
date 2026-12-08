import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { IMMO_TOOL_KEYS, IMMO_TOOLS, toolPackOf, type ImmoToolKey } from "./ai-tool-packs";

const company = z.string().uuid();

/** Solde de chaque forfait IA Immo (offerts du mois et crédits achetés). Visible par toute personne ayant accès à l'agence. */
export const getImmoToolStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: company }).parse(v))
  .handler(async ({ data, context }) => {
    const own = await (context.supabase as unknown as SupabaseClient)
      .from("companies")
      .select("id")
      .eq("id", data.companyId)
      .maybeSingle();
    if (!own.data) throw new Error("Agence introuvable.");
    const { admin } = await import("./team.server");
    const svc = (await admin()) as unknown as SupabaseClient;
    const out = {} as Record<ImmoToolKey, { used: number; free: number; credits: number }>;
    for (const t of IMMO_TOOL_KEYS) {
      const r = await svc.rpc("tool_status", {
        _company: data.companyId,
        _tool: t,
        _free: IMMO_TOOLS[t].free,
      });
      const v = (r.data ?? {}) as { used?: number; free?: number; credits?: number };
      out[t] = {
        used: Number(v.used ?? 0),
        free: Number(v.free ?? IMMO_TOOLS[t].free),
        credits: Number(v.credits ?? 0),
      };
    }
    return out;
  });

/** Achat d'un pack (dirigeant uniquement) : paiement unique Stripe, crédité par le webhook. */
export const startImmoToolCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({ tool: z.enum(IMMO_TOOL_KEYS), pack: z.string().min(1).max(20) })
      .refine((x) => Boolean(toolPackOf(x.tool, x.pack)), { message: "Pack inconnu" })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const { createToolPackCheckoutSession, createCustomer } = await import("./stripe.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { siteOrigin } = await import("./email.server");
    const { data: co, error } = await context.supabase
      .from("companies")
      .select("id,name,email,stripe_customer_id")
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (error || !co) throw new Error("Réservé au dirigeant de l'agence.");
    let customerId = co.stripe_customer_id as string | null;
    if (!customerId) {
      customerId = (await createCustomer({ companyId: co.id, email: co.email, name: co.name })).id;
      const saved = await supabaseAdmin
        .from("companies")
        .update({ stripe_customer_id: customerId })
        .eq("id", co.id);
      if (saved.error) throw new Error("Client de paiement non enregistré");
    }
    const session = await createToolPackCheckoutSession({
      tool: data.tool,
      pack: data.pack,
      companyId: co.id,
      customerId,
      origin: siteOrigin(),
    });
    return { url: session.url };
  });

/* ---------- Solde de groupe (catalogue) ---------- */

const sha256 = async (s: string) => {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(s).digest("hex");
};

/** Charge l'agence et vérifie que la personne connectée en est la dirigeante. */
async function ownCompany(context: { supabase: unknown; userId: string }, companyId: string) {
  const r = await (context.supabase as SupabaseClient)
    .from("companies")
    .select("id,name")
    .eq("id", companyId)
    .eq("owner_id", context.userId)
    .maybeSingle();
  if (!r.data) throw new Error("Réservé au dirigeant de l'agence.");
  const { admin } = await import("./team.server");
  return {
    co: r.data as { id: string; name: string },
    svc: (await admin()) as unknown as SupabaseClient,
  };
}

/** État du solde de groupe : rattachée à une agence centrale, ou centrale avec ses agences. */
export const getCreditPool = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: company }).parse(v))
  .handler(async ({ data, context }) => {
    const own = await (context.supabase as unknown as SupabaseClient)
      .from("companies")
      .select("id")
      .eq("id", data.companyId)
      .maybeSingle();
    if (!own.data) throw new Error("Agence introuvable.");
    const { admin } = await import("./team.server");
    const svc = (await admin()) as unknown as SupabaseClient;
    const [link, members, code] = await Promise.all([
      svc
        .from("ai_credit_pool_links")
        .select("pool_company")
        .eq("member_company", data.companyId)
        .maybeSingle(),
      svc.from("ai_credit_pool_links").select("member_company").eq("pool_company", data.companyId),
      svc
        .from("ai_credit_pool_codes")
        .select("pool_company")
        .eq("pool_company", data.companyId)
        .maybeSingle(),
    ]);
    const ids = [
      ...((members.data ?? []) as { member_company: string }[]).map((m) => m.member_company),
      ...(link.data ? [(link.data as { pool_company: string }).pool_company] : []),
    ];
    const names = new Map<string, string>();
    if (ids.length) {
      const n = await svc.from("companies").select("id,name").in("id", ids);
      for (const c of (n.data ?? []) as { id: string; name: string }[]) names.set(c.id, c.name);
    }
    const pool = link.data ? (link.data as { pool_company: string }).pool_company : null;
    return {
      pooledTo: pool ? { id: pool, name: names.get(pool) ?? "Agence centrale" } : null,
      members: ((members.data ?? []) as { member_company: string }[]).map((m) => ({
        id: m.member_company,
        name: names.get(m.member_company) ?? "Agence",
      })),
      hasCode: Boolean(code.data),
    };
  });

/** Génère (ou remplace) le code d'invitation de l'agence centrale. Affiché une seule fois. */
export const createPoolCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: company }).parse(v))
  .handler(async ({ data, context }) => {
    const { co, svc } = await ownCompany(context, data.companyId);
    const l = await svc
      .from("ai_credit_pool_links")
      .select("member_company")
      .eq("member_company", co.id)
      .maybeSingle();
    if (l.data) throw new Error("Cette agence est déjà rattachée à un solde de groupe.");
    const { randomBytes } = await import("node:crypto");
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const raw = Array.from(randomBytes(12), (b) => alphabet[b % alphabet.length]).join("");
    const code = `GRP-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
    const up = await svc.from("ai_credit_pool_codes").upsert(
      {
        pool_company: co.id,
        code_hash: await sha256(code),
        created_at: new Date().toISOString(),
      },
      { onConflict: "pool_company" },
    );
    if (up.error) throw new Error("Code non enregistré, réessayez.");
    return { code };
  });

/** Rattache l'agence au solde de groupe d'une agence centrale grâce à son code. */
export const joinCreditPool = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: company, code: z.string().trim().min(8).max(40) }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const { co, svc } = await ownCompany(context, data.companyId);
    const hash = await sha256(data.code.trim().toUpperCase());
    const found = await svc
      .from("ai_credit_pool_codes")
      .select("pool_company")
      .eq("code_hash", hash)
      .maybeSingle();
    const pool = (found.data as { pool_company: string } | null)?.pool_company;
    if (!pool)
      throw new Error("Code invalide ou remplacé : demandez-en un nouveau à l'agence centrale.");
    if (pool === co.id) throw new Error("Une agence ne peut pas se rattacher à elle-même.");
    const [asMember, hasMembers, poolIsMember] = await Promise.all([
      svc
        .from("ai_credit_pool_links")
        .select("member_company")
        .eq("member_company", co.id)
        .maybeSingle(),
      svc.from("ai_credit_pool_links").select("member_company").eq("pool_company", co.id).limit(1),
      svc
        .from("ai_credit_pool_links")
        .select("member_company")
        .eq("member_company", pool)
        .maybeSingle(),
    ]);
    if (asMember.data) throw new Error("Cette agence est déjà rattachée à un solde de groupe.");
    if ((hasMembers.data ?? []).length)
      throw new Error("Cette agence est elle-même centrale : détachez d'abord ses agences.");
    if (poolIsMember.data)
      throw new Error("Cette agence centrale est elle-même rattachée à un autre groupe.");
    const ins = await svc
      .from("ai_credit_pool_links")
      .insert({ member_company: co.id, pool_company: pool });
    if (ins.error) throw new Error("Rattachement impossible, réessayez.");
    return { ok: true };
  });

/** Détache : l'agence rattachée se retire seule, ou l'agence centrale retire l'une de ses agences (memberId). */
export const leaveCreditPool = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: company, memberId: z.string().uuid().optional() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const { co, svc } = await ownCompany(context, data.companyId);
    const q = svc.from("ai_credit_pool_links").delete();
    const r = data.memberId
      ? await q.eq("member_company", data.memberId).eq("pool_company", co.id)
      : await q.eq("member_company", co.id);
    if (r.error) throw new Error("Détachement impossible, réessayez.");
    return { ok: true };
  });

/* ---------- Plafond mensuel par négociateur (catalogue) ---------- */

const parisMonth = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }).slice(0, 7);

/** Négociateurs de l'agence avec leur plafond du mois et leur consommation (dirigeant uniquement). */
export const listCatalogLimits = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: company }).parse(v))
  .handler(async ({ data, context }) => {
    const { svc } = await ownCompany(context, data.companyId);
    const [mem, emps, lims, use] = await Promise.all([
      svc
        .from("company_members")
        .select("user_id")
        .eq("company_id", data.companyId)
        .neq("role", "external"),
      svc
        .from("employees")
        .select("name,user_id")
        .eq("company_id", data.companyId)
        .not("user_id", "is", null),
      svc
        .from("catalog_user_limits")
        .select("user_id,monthly_limit")
        .eq("company_id", data.companyId),
      svc
        .from("catalog_user_usage")
        .select("user_id,units")
        .eq("company_id", data.companyId)
        .eq("month", parisMonth()),
    ]);
    const name = new Map(
      ((emps.data ?? []) as { name: string; user_id: string }[]).map((e) => [e.user_id, e.name]),
    );
    const lim = new Map(
      ((lims.data ?? []) as { user_id: string; monthly_limit: number }[]).map((l) => [
        l.user_id,
        l.monthly_limit,
      ]),
    );
    const used = new Map(
      ((use.data ?? []) as { user_id: string; units: number }[]).map((u) => [u.user_id, u.units]),
    );
    return {
      people: ((mem.data ?? []) as { user_id: string }[])
        .filter((m) => m.user_id !== context.userId)
        .map((m) => ({
          userId: m.user_id,
          name: name.get(m.user_id) ?? "Collaborateur",
          limit: lim.get(m.user_id) ?? null,
          used: used.get(m.user_id) ?? 0,
        })),
    };
  });

/** Fixe (ou retire avec null) le plafond mensuel d'annonces d'un négociateur. */
export const setCatalogLimit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: company,
        userId: z.string().uuid(),
        limit: z.number().int().min(0).max(100000).nullable(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const { svc } = await ownCompany(context, data.companyId);
    const m = await svc
      .from("company_members")
      .select("user_id")
      .eq("company_id", data.companyId)
      .eq("user_id", data.userId)
      .maybeSingle();
    if (!m.data) throw new Error("Cette personne ne fait pas partie de l'agence.");
    const r =
      data.limit === null
        ? await svc
            .from("catalog_user_limits")
            .delete()
            .eq("company_id", data.companyId)
            .eq("user_id", data.userId)
        : await svc.from("catalog_user_limits").upsert(
            {
              company_id: data.companyId,
              user_id: data.userId,
              monthly_limit: data.limit,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "company_id,user_id" },
          );
    if (r.error) throw new Error("Plafond non enregistré, réessayez.");
    return { ok: true };
  });
