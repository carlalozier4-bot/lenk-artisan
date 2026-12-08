import type { SupabaseClient } from "@supabase/supabase-js";
import { PAGE_SIZE, type CatalogFilters, type CatalogRow } from "./catalog.functions";

type Db = SupabaseClient;

const COLS =
  "id,title,city,postal_code,transaction,property_type,surface,rooms,dpe_class,current_price,first_price,is_prestige,status,processing_status,first_seen_at,last_seen_at,photo_url";

/** Liste filtrée du catalogue d'une agence. Le client reçu décide des droits (sécurité par ligne ou client service déjà vérifié). */
export async function runCatalogList(db: Db, companyId: string, filters: CatalogFilters) {
  const f = filters;
  let favIds: string[] | null = null;
  const favs = (
    await db.from("catalog_favorites").select("property_id").eq("company_id", companyId)
  ).data as { property_id: string }[] | null;
  const favSet = new Set((favs ?? []).map((x) => x.property_id));
  if (f.favoritesOnly) favIds = [...favSet];
  let q = db
    .from("catalog_properties")
    .select(COLS, { count: "exact" })
    .eq("company_id", companyId);
  if (f.status !== "all") q = q.eq("status", f.status);
  if (f.transaction) q = q.eq("transaction", f.transaction);
  if (f.types?.length) q = q.in("property_type", f.types);
  if (f.priceMin != null) q = q.gte("current_price", f.priceMin);
  if (f.priceMax != null) q = q.lte("current_price", f.priceMax);
  if (f.surfaceMin != null) q = q.gte("surface", f.surfaceMin);
  if (f.surfaceMax != null) q = q.lte("surface", f.surfaceMax);
  if (f.postalCodes?.length) q = q.or(f.postalCodes.map((p) => `postal_code.like.${p}*`).join(","));
  if (f.dpe?.length) q = q.in("dpe_class", f.dpe);
  if (f.processing) q = q.eq("processing_status", f.processing);
  if (f.prestige) q = q.eq("is_prestige", true);
  if (favIds) q = q.in("id", favIds.length ? favIds : ["00000000-0000-0000-0000-000000000000"]);
  q =
    f.sort === "price_asc"
      ? q.order("current_price", { ascending: true, nullsFirst: false })
      : f.sort === "price_desc"
        ? q.order("current_price", { ascending: false, nullsFirst: false })
        : f.sort === "oldest"
          ? q.order("first_seen_at", { ascending: true })
          : q.order("last_seen_at", { ascending: false });
  q = q.range(f.page * PAGE_SIZE, f.page * PAGE_SIZE + PAGE_SIZE - 1);
  const r = await q;
  if (r.error) throw new Error("Catalogue indisponible.");
  const props = (r.data ?? []) as Omit<CatalogRow, "portals" | "favorite">[];
  const ids = props.map((p) => p.id);
  const ls = ids.length
    ? ((
        await db
          .from("catalog_listings")
          .select("property_id,portal,status")
          .eq("company_id", companyId)
          .in("property_id", ids)
      ).data as { property_id: string; portal: string; status: string }[])
    : [];
  const rows: CatalogRow[] = props.map((p) => ({
    ...p,
    portals: [
      ...new Set(
        ls.filter((l) => l.property_id === p.id && l.status === "active").map((l) => l.portal),
      ),
    ],
    favorite: favSet.has(p.id),
  }));
  return { rows, total: (r.count as number | null) ?? rows.length };
}

/** Fiche d'un bien : bien, annonces sources (avec photos) et courbe de prix. */
export async function runCatalogProperty(db: Db, companyId: string, id: string) {
  const p = await db
    .from("catalog_properties")
    .select("*")
    .eq("company_id", companyId)
    .eq("id", id)
    .maybeSingle();
  if (!p.data) throw new Error("Bien introuvable.");
  const [ls, hist] = await Promise.all([
    db
      .from("catalog_listings")
      .select(
        "id,provider,portal,external_id,source_url,price,surface,advertiser_type,advertiser_name,status,provider_updated_at,photos",
      )
      .eq("company_id", companyId)
      .eq("property_id", id)
      .order("provider_updated_at", { ascending: false }),
    db
      .from("catalog_price_history")
      .select("price,observed_at")
      .eq("company_id", companyId)
      .eq("property_id", id)
      .order("observed_at"),
  ]);
  // Un même relevé de prix vu sur plusieurs portails n'apparaît qu'une fois dans la courbe.
  const seen = new Set<string>();
  const history = ((hist.data ?? []) as { price: number; observed_at: string }[]).filter((h) => {
    const k = `${h.observed_at}|${h.price}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return {
    property: p.data as CatalogRow & { note: string },
    listings: (ls.data ?? []) as {
      id: string;
      provider: string;
      portal: string;
      external_id: string;
      source_url: string;
      price: number | null;
      surface: number | null;
      advertiser_type: string | null;
      advertiser_name: string;
      status: string;
      provider_updated_at: string;
      photos: string[] | null;
    }[],
    history,
  };
}
