import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { myMembership } from "./team.server";
import { IMMO_COLLAB_PERMISSION } from "./immo-collab.functions";
import { catalogFiltersSchema } from "./catalog.functions";

/** Consultation du catalogue par un négociateur : droit « immo_collab » vérifié, lecture seule, sans suivi interne du dirigeant. */
async function collabDb(userId: string) {
  const m = await myMembership(userId, IMMO_COLLAB_PERMISSION);
  if (!m) throw new Error("Votre compte n'a pas accès à l'espace négociateur.");
  return { db: m.svc, companyId: m.companyId };
}

export const collabCatalogList = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ filters: catalogFiltersSchema }).parse(v))
  .handler(async ({ data, context }) => {
    const { db, companyId } = await collabDb(context.userId);
    const { runCatalogList } = await import("./catalog-query.server");
    // Le suivi interne (statut de traitement, favoris) est celui du dirigeant : il n'est pas filtrable ici.
    const { processing: _p, favoritesOnly: _f, ...filters } = data.filters;
    void _p;
    void _f;
    const r = await runCatalogList(db, companyId, { ...filters, status: "active" });
    return {
      total: r.total,
      rows: r.rows.map((x) => ({ ...x, favorite: false })),
    };
  });

export const collabCatalogProperty = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const { db, companyId } = await collabDb(context.userId);
    const { runCatalogProperty } = await import("./catalog-query.server");
    const r = await runCatalogProperty(db, companyId, data.id);
    return { ...r, property: { ...r.property, note: "" } };
  });

/** Résumé du catalogue pour le négociateur : zone suivie, dernière synchro et son plafond mensuel. */
export const collabCatalogStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { db, companyId } = await collabDb(context.userId);
    const month = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }).slice(0, 7);
    const { streamConfigured } = await import("./catalog-stream-estate.server");
    const live = streamConfigured();
    const [tot, act, st, zones, lim, use] = await Promise.all([
      db
        .from("catalog_properties")
        .select("id", { count: "exact", head: true })
        .eq("company_id", companyId),
      db
        .from("catalog_properties")
        .select("id", { count: "exact", head: true })
        .eq("company_id", companyId)
        .eq("status", "active"),
      db
        .from("catalog_sync_state")
        .select("last_success_at")
        .eq("company_id", companyId)
        .eq("provider", live ? "stream_estate" : "demo")
        .maybeSingle(),
      db.from("catalog_settings").select("zipcodes").eq("company_id", companyId).maybeSingle(),
      db
        .from("catalog_user_limits")
        .select("monthly_limit")
        .eq("company_id", companyId)
        .eq("user_id", context.userId)
        .maybeSingle(),
      db
        .from("catalog_user_usage")
        .select("units")
        .eq("company_id", companyId)
        .eq("user_id", context.userId)
        .eq("month", month)
        .maybeSingle(),
    ]);
    return {
      companyId,
      mode: live ? ("live" as const) : ("demo" as const),
      total: tot.count ?? 0,
      active: act.count ?? 0,
      lastSyncAt: (st.data as { last_success_at: string | null } | null)?.last_success_at ?? null,
      zipcodes: (zones.data as { zipcodes: string[] } | null)?.zipcodes ?? [],
      round: 0,
      limit: (lim.data as { monthly_limit: number } | null)?.monthly_limit ?? null,
      used: (use.data as { units: number } | null)?.units ?? 0,
    };
  });
