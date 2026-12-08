import type { SupabaseClient } from "@supabase/supabase-js";
import {
  SURFACE_TOLERANCE,
  eventId,
  fingerprint,
  isPrestige,
  type NormalizedListing,
} from "./catalog";

type Db = SupabaseClient;
type ListingRow = {
  id: string;
  property_id: string;
  price: number | null;
  provider_updated_at: string;
  status: string;
  dissociated: boolean;
};
type PropRow = { id: string; first_price: number | null };

export type IngestReport = {
  received: number;
  duplicates: number;
  created: number;
  updated: number;
  archived: number;
  priceChanges: number;
  skippedStale: number;
};

/**
 * Point d'entrée UNIQUE de l'ingestion (webhook, relecture planifiée, démonstration).
 * Idempotente : journal d'événements, identifiant externe unique, jamais d'écrasement par une donnée plus ancienne.
 */
export async function ingestListings(
  db: Db,
  companyId: string,
  items: NormalizedListing[],
): Promise<IngestReport> {
  const rep: IngestReport = {
    received: items.length,
    duplicates: 0,
    created: 0,
    updated: 0,
    archived: 0,
    priceChanges: 0,
    skippedStale: 0,
  };
  const touched = new Set<string>();
  for (const it of items) {
    const ev = await db
      .from("catalog_provider_events")
      .upsert(
        {
          company_id: companyId,
          provider: it.provider,
          event_id: eventId(it),
          event_type: it.expired ? "archived" : "upserted",
        },
        { onConflict: "company_id,provider,event_id", ignoreDuplicates: true },
      )
      .select("id");
    if (ev.error) throw new Error("Journal de synchronisation indisponible.");
    if (!ev.data?.length) {
      rep.duplicates++;
      continue;
    }
    const existing = (
      await db
        .from("catalog_listings")
        .select("id,property_id,price,provider_updated_at,status,dissociated")
        .eq("company_id", companyId)
        .eq("provider", it.provider)
        .eq("external_id", it.externalId)
        .maybeSingle()
    ).data as ListingRow | null;
    if (existing && new Date(existing.provider_updated_at) > new Date(it.providerUpdatedAt)) {
      rep.skippedStale++;
      continue;
    }

    let propertyId = existing?.property_id;
    if (!propertyId) {
      const fp = fingerprint(it);
      let found: PropRow | null = null;
      if (it.providerPropertyId) {
        found = (
          await db
            .from("catalog_properties")
            .select("id,first_price")
            .eq("company_id", companyId)
            .eq("provider_property_id", it.providerPropertyId)
            .maybeSingle()
        ).data as PropRow | null;
      }
      if (!found) {
        let cand = db
          .from("catalog_properties")
          .select("id,first_price")
          .eq("company_id", companyId)
          .eq("fingerprint", fp);
        cand =
          it.surface == null
            ? cand.is("surface", null)
            : cand
                .gte("surface", it.surface - SURFACE_TOLERANCE)
                .lte("surface", it.surface + SURFACE_TOLERANCE);
        found = (await cand.order("first_seen_at").limit(1).maybeSingle()).data as PropRow | null;
      }
      if (!found) {
        const ins = await db
          .from("catalog_properties")
          .insert({
            company_id: companyId,
            provider_property_id: it.providerPropertyId ?? null,
            fingerprint: fp,
            transaction: it.transaction,
            property_type: it.propertyType,
            title: it.title,
            city: it.city,
            postal_code: it.postalCode,
            surface: it.surface,
            rooms: it.rooms,
            dpe_class: it.dpe,
            current_price: it.price,
            first_price: it.price,
            is_prestige: isPrestige(it.transaction, it.price),
            first_seen_at: it.providerUpdatedAt,
          })
          .select("id,first_price")
          .single();
        if (ins.error) throw new Error("Bien non créé.");
        found = ins.data as PropRow;
        rep.created++;
      }
      propertyId = found.id;
    }

    const up = await db
      .from("catalog_listings")
      .upsert(
        {
          company_id: companyId,
          property_id: propertyId,
          provider: it.provider,
          portal: it.portal,
          external_id: it.externalId,
          source_url: it.sourceUrl,
          price: it.price,
          surface: it.surface,
          rooms: it.rooms,
          advertiser_type: it.advertiserType,
          advertiser_name: it.advertiserName,
          photos: it.photos,
          description: it.description,
          status: it.expired ? "archived" : "active",
          provider_updated_at: it.providerUpdatedAt,
          last_synced_at: new Date().toISOString(),
          archived_at: it.expired ? new Date().toISOString() : null,
        },
        { onConflict: "company_id,provider,external_id" },
      )
      .select("id")
      .single();
    if (up.error) throw new Error("Annonce non enregistrée.");
    const listingId = String((up.data as { id: string }).id);
    if (existing) {
      rep.updated++;
      if (it.expired && existing.status !== "archived") rep.archived++;
    }
    if (it.price != null && (!existing || existing.price !== it.price)) {
      await db.from("catalog_price_history").upsert(
        {
          company_id: companyId,
          property_id: propertyId,
          listing_id: listingId,
          price: it.price,
          observed_at: it.providerUpdatedAt,
        },
        { onConflict: "listing_id,observed_at,price", ignoreDuplicates: true },
      );
      if (existing) rep.priceChanges++;
    }
    await db
      .from("catalog_provider_events")
      .update({ processed_at: new Date().toISOString() })
      .eq("company_id", companyId)
      .eq("provider", it.provider)
      .eq("event_id", eventId(it));
    touched.add(propertyId);
  }
  for (const id of touched) await refreshProperty(db, companyId, id);
  return rep;
}

/** Recalcule le bien depuis ses annonces actives : prix, statut, photo, prestige. Archivé seulement si toutes ses annonces le sont. */
async function refreshProperty(db: Db, companyId: string, propertyId: string) {
  const ls = (
    await db
      .from("catalog_listings")
      .select("price,status,photos,provider_updated_at,dissociated")
      .eq("company_id", companyId)
      .eq("property_id", propertyId)
      .eq("dissociated", false)
      .order("provider_updated_at", { ascending: false })
  ).data as
    | { price: number | null; status: string; photos: string[]; provider_updated_at: string }[]
    | null;
  if (!ls?.length) return;
  const active = ls.filter((l) => l.status === "active");
  const ref = active[0] ?? ls[0]!;
  const p = (
    await db.from("catalog_properties").select("transaction,status").eq("id", propertyId).single()
  ).data as {
    transaction: "location" | "achat";
    status: string;
  };
  const now = new Date().toISOString();
  await db
    .from("catalog_properties")
    .update({
      current_price: ref.price,
      is_prestige: isPrestige(p.transaction, ref.price),
      photo_url: ref.photos?.[0] ?? "",
      status: active.length ? "active" : "archived",
      archived_at: active.length ? null : p.status === "archived" ? undefined : now,
      last_seen_at: ref.provider_updated_at,
      updated_at: now,
    })
    .eq("id", propertyId);
}
