import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DEMO_ROUNDS, demoFeed } from "./catalog-demo";
import { DPE_CLASSES, PROCESSING, PROPERTY_TYPES } from "./catalog";

type Db = SupabaseClient;
const rls = (c: { supabase: unknown }) => c.supabase as Db;
const admin = async () =>
  (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as Db;

export const PAGE_SIZE = 25;

export const catalogFiltersSchema = z.object({
  transaction: z.enum(["location", "achat"]).optional(),
  types: z.array(z.enum(PROPERTY_TYPES)).max(6).optional(),
  priceMin: z.number().min(0).optional(),
  priceMax: z.number().min(0).optional(),
  surfaceMin: z.number().min(0).optional(),
  surfaceMax: z.number().min(0).optional(),
  postalCodes: z
    .array(z.string().regex(/^\d{2,5}$/))
    .max(20)
    .optional(),
  dpe: z.array(z.enum(DPE_CLASSES)).max(7).optional(),
  status: z.enum(["active", "archived", "all"]).default("active"),
  processing: z
    .enum(Object.keys(PROCESSING) as [keyof typeof PROCESSING, ...(keyof typeof PROCESSING)[]])
    .optional(),
  prestige: z.boolean().optional(),
  favoritesOnly: z.boolean().optional(),
  sort: z.enum(["recent", "price_asc", "price_desc", "oldest"]).default("recent"),
  page: z.number().int().min(0).max(1000).default(0),
});
export type CatalogFilters = z.infer<typeof catalogFiltersSchema>;

export type CatalogRow = {
  id: string;
  title: string;
  city: string;
  postal_code: string;
  transaction: "location" | "achat";
  property_type: string;
  surface: number | null;
  rooms: number | null;
  dpe_class: string | null;
  current_price: number | null;
  first_price: number | null;
  is_prestige: boolean;
  status: "active" | "archived";
  processing_status: keyof typeof PROCESSING;
  first_seen_at: string;
  last_seen_at: string;
  portals: string[];
  favorite: boolean;
  photo_url: string;
};

const COLS =
  "id,title,city,postal_code,transaction,property_type,surface,rooms,dpe_class,current_price,first_price,is_prestige,status,processing_status,first_seen_at,last_seen_at,photo_url";

export const listCatalog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: z.string().uuid(), filters: catalogFiltersSchema }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const { runCatalogList } = await import("./catalog-query.server");
    return runCatalogList(rls(context), data.companyId, data.filters);
  });

export type CatalogStatus = {
  mode: "demo" | "live";
  total: number;
  active: number;
  lastSyncAt: string | null;
  round: number;
  zipcodes: string[];
};

export const getCatalogStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const db = rls(context);
    const [t, a] = await Promise.all([
      db
        .from("catalog_properties")
        .select("id", { count: "exact", head: true })
        .eq("company_id", data.companyId),
      db
        .from("catalog_properties")
        .select("id", { count: "exact", head: true })
        .eq("company_id", data.companyId)
        .eq("status", "active"),
    ]);
    const adm = await admin();
    const { streamConfigured } = await import("./catalog-stream-estate.server");
    const live = streamConfigured();
    const st = (
      await adm
        .from("catalog_sync_state")
        .select("cursor,last_success_at")
        .eq("company_id", data.companyId)
        .eq("provider", live ? "stream_estate" : "demo")
        .maybeSingle()
    ).data as { cursor: string | null; last_success_at: string | null } | null;
    const zones = (
      await db
        .from("catalog_settings")
        .select("zipcodes")
        .eq("company_id", data.companyId)
        .maybeSingle()
    ).data as { zipcodes: string[] } | null;
    return {
      zipcodes: zones?.zipcodes ?? [],
      mode: live ? "live" : "demo",
      total: t.count ?? 0,
      active: a.count ?? 0,
      lastSyncAt: st?.last_success_at ?? null,
      round: live ? 0 : Number(st?.cursor ?? 0),
    } as CatalogStatus;
  });

export const getCatalogProperty = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: z.string().uuid(), id: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const { runCatalogProperty } = await import("./catalog-query.server");
    return runCatalogProperty(rls(context), data.companyId, data.id);
  });

export const setCatalogProcessing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        id: z.string().uuid(),
        status: z.enum(
          Object.keys(PROCESSING) as [keyof typeof PROCESSING, ...(keyof typeof PROCESSING)[]],
        ),
        note: z.string().max(1000).optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const patch: Record<string, unknown> = {
      processing_status: data.status,
      updated_at: new Date().toISOString(),
    };
    if (data.note !== undefined) patch["note"] = data.note;
    const r = await rls(context)
      .from("catalog_properties")
      .update(patch)
      .eq("company_id", data.companyId)
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (r.error || !r.data) throw new Error("Mise à jour impossible.");
    return { ok: true };
  });

export const toggleCatalogFavorite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: z.string().uuid(), id: z.string().uuid(), on: z.boolean() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const db = rls(context);
    const r = data.on
      ? await db
          .from("catalog_favorites")
          .upsert(
            { user_id: context.userId, property_id: data.id, company_id: data.companyId },
            { onConflict: "user_id,property_id", ignoreDuplicates: true },
          )
      : await db
          .from("catalog_favorites")
          .delete()
          .eq("user_id", context.userId)
          .eq("property_id", data.id);
    if (r.error) throw new Error("Favori non enregistré.");
    return { ok: true };
  });

const SYNC_BATCH = 12;

/** Synchronisation par lots courts (chaque appel reste sous le délai du serveur) : aujourd'hui sur le fournisseur de démonstration ; le fournisseur réel s'y branchera sans changer le reste. */
export const syncCatalog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        round: z.number().int().min(1).max(DEMO_ROUNDS).optional(),
        offset: z.number().int().min(0).default(0),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const access = await rls(context).rpc("can_access_company", {
      _company: data.companyId,
      _resource: "immo",
    });
    if (access.error || access.data !== true) throw new Error("Accès refusé.");
    const adm = await admin();
    const { ingestListings } = await import("./catalog-ingest.server");
    let round = data.round;
    if (!round) {
      const st = (
        await adm
          .from("catalog_sync_state")
          .select("cursor")
          .eq("company_id", data.companyId)
          .eq("provider", "demo")
          .maybeSingle()
      ).data as { cursor: string | null } | null;
      round = Math.min(Number(st?.cursor ?? 0) + 1, DEMO_ROUNDS);
    }
    const feed = demoFeed(round);
    const batch = feed.slice(data.offset, data.offset + SYNC_BATCH);
    const report = await ingestListings(adm, data.companyId, batch);
    const next = data.offset + batch.length;
    const done = next >= feed.length;
    if (done) {
      const now = new Date().toISOString();
      await adm.from("catalog_sync_state").upsert(
        {
          company_id: data.companyId,
          provider: "demo",
          cursor: String(round),
          last_run_at: now,
          last_success_at: now,
          consecutive_failures: 0,
        },
        { onConflict: "company_id,provider" },
      );
    }
    return { round, report, done, next, total: feed.length };
  });

export const saveCatalogZone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        zipcodes: z.array(z.string().regex(/^\d{5}$/, "Codes postaux à 5 chiffres")).max(20),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const r = await rls(context)
      .from("catalog_settings")
      .upsert(
        {
          company_id: data.companyId,
          zipcodes: [...new Set(data.zipcodes)],
          updated_at: new Date().toISOString(),
        },
        { onConflict: "company_id" },
      );
    if (r.error) throw new Error("Zone non enregistrée.");
    return { ok: true };
  });

/**
 * Synchronisation avec le vrai fournisseur (Stream Estate), par lots courts : ventes puis locations, page par page.
 * Une synchronisation consomme UN crédit du forfait « Catalogue » (quota offert du mois, puis crédits achetés), décompté au départ
 * et remboursé si la première page échoue. Les appels suivants doivent porter l'identifiant de cette synchronisation (30 min).
 */
export const syncCatalogLive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        /** Absents au démarrage : la synchronisation reprend là où elle s'était arrêtée. */
        phase: z.number().int().min(0).max(1).optional(),
        page: z.number().int().min(1).max(200).optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const access = await rls(context).rpc("can_access_company", {
      _company: data.companyId,
      _resource: "immo",
    });
    let isCollab = false;
    if (access.error || access.data !== true) {
      isCollab = true;
      // Négociateur de l'agence (droit « immo_collab ») : il peut synchroniser, dans la limite de son plafond mensuel.
      const { myMembership } = await import("./team.server");
      const m = await myMembership(context.userId, "immo_collab");
      if (!m || m.companyId !== data.companyId) throw new Error("Accès refusé.");
    }
    const zones = (
      await (
        await admin()
      )
        .from("catalog_settings")
        .select("zipcodes")
        .eq("company_id", data.companyId)
        .maybeSingle()
    ).data as { zipcodes: string[] } | null;
    if (!zones?.zipcodes.length)
      throw new Error("Indiquez d'abord les codes postaux de votre zone (bloc « Zone suivie »).");
    const adm = await admin();
    const { fetchStreamPage, STREAM_MAX_PAGES } = await import("./catalog-stream-estate.server");
    const { ingestListings } = await import("./catalog-ingest.server");
    const { mapStreamProperty } = await import("./catalog-stream-estate");
    const { IMMO_TOOLS } = await import("./ai-tool-packs");

    const st = (
      await adm
        .from("catalog_sync_state")
        .select("cursor,last_success_at")
        .eq("company_id", data.companyId)
        .eq("provider", "stream_estate")
        .maybeSingle()
    ).data as { cursor: string | null; last_success_at: string | null } | null;
    const since = st?.last_success_at ? st.last_success_at.slice(0, 10) : null;
    let pos = { phase: 0, page: 1 };
    if (data.phase !== undefined && data.page !== undefined)
      pos = { phase: data.phase, page: data.page };
    else {
      const [ph, pg] = String(st?.cursor ?? "")
        .split(":")
        .map(Number);
      if (ph === 0 || ph === 1) pos = { phase: ph, page: Math.max(1, pg || 1) };
    }

    // Chaque bien récupéré est facturé 0,01 € par le fournisseur : on vérifie le solde AVANT d'interroger.
    const isAdmin = Boolean(
      (
        await adm
          .from("platform_admins")
          .select("user_id")
          .eq("user_id", context.userId)
          .maybeSingle()
      ).data,
    );
    const free = IMMO_TOOLS.catalogue.free;
    if (!isAdmin) {
      const t = await adm.rpc("tool_status", {
        _company: data.companyId,
        _tool: "catalogue",
        _free: free,
      });
      const v = (t.data ?? {}) as { used?: number; credits?: number };
      if (t.error || Math.max(0, free - (v.used ?? 0)) + (v.credits ?? 0) <= 0)
        throw new Error(
          `Plus d'annonces disponibles dans votre forfait (${free} offertes par mois). Achetez un pack dans Paramètres → Forfaits IA.`,
        );
    }

    // Plafond mensuel fixé par le dirigeant pour ce négociateur (aucune ligne = pas de plafond).
    const month = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }).slice(0, 7);
    let userRoom = Infinity;
    if (!isAdmin) {
      const [lim, use] = await Promise.all([
        adm
          .from("catalog_user_limits")
          .select("monthly_limit")
          .eq("company_id", data.companyId)
          .eq("user_id", context.userId)
          .maybeSingle(),
        adm
          .from("catalog_user_usage")
          .select("units")
          .eq("company_id", data.companyId)
          .eq("user_id", context.userId)
          .eq("month", month)
          .maybeSingle(),
      ]);
      const cap = (lim.data as { monthly_limit: number } | null)?.monthly_limit;
      if (isCollab && cap === undefined)
        throw new Error(
          "La synchronisation est réservée aux négociateurs ayant un plafond : demandez au dirigeant de vous en fixer un (Paramètres → Forfaits IA).",
        );
      if (cap !== undefined) {
        userRoom = Math.max(0, cap - ((use.data as { units: number } | null)?.units ?? 0));
        if (userRoom <= 0)
          throw new Error(
            `Votre plafond mensuel de ${cap} annonces est atteint. Demandez au dirigeant de le relever.`,
          );
      }
    }

    const pg = await fetchStreamPage({
      transactionType: pos.phase === 0 ? 0 : 1,
      zipcodes: zones.zipcodes,
      page: pos.page,
      since,
    });
    let members = pg.members;
    let exhausted = false;
    let capped = false;
    if (members.length > userRoom) {
      members = members.slice(0, userRoom);
      capped = true;
    }
    if (!isAdmin && members.length) {
      const c = await adm.rpc("tool_consume_units", {
        _company: data.companyId,
        _tool: "catalogue",
        _free: free,
        _n: members.length,
      });
      if (c.error) throw new Error("Vérification du forfait impossible, réessayez.");
      const granted = Number((c.data as { granted?: number }).granted ?? 0);
      if (granted < members.length) {
        exhausted = true;
        members = members.slice(0, granted);
      }
    }
    if (!isAdmin && members.length)
      await adm.rpc("catalog_user_add", {
        _company: data.companyId,
        _user: context.userId,
        _month: month,
        _n: members.length,
      });
    const report = await ingestListings(adm, data.companyId, members.flatMap(mapStreamProperty));
    let next: { phase: number; page: number } | null;
    if (exhausted || capped) next = null;
    else if (pg.hasNext && pos.page < STREAM_MAX_PAGES)
      next = { phase: pos.phase, page: pos.page + 1 };
    else if (pos.phase === 0) next = { phase: 1, page: 1 };
    else next = null;
    const now = new Date().toISOString();
    const complete = !exhausted && !capped && !next;
    await adm.from("catalog_sync_state").upsert(
      {
        company_id: data.companyId,
        provider: "stream_estate",
        cursor: complete ? null : `${(next ?? pos).phase}:${(next ?? pos).page}`,
        last_run_at: now,
        ...(complete ? { last_success_at: now, consecutive_failures: 0 } : {}),
      },
      { onConflict: "company_id,provider" },
    );
    return {
      report,
      next,
      exhausted,
      capped,
      imported: members.length,
      label: `${pos.phase === 0 ? "Ventes" : "Locations"} · page ${pos.page}`,
    };
  });
