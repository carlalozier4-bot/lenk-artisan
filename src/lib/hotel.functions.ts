import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  CLASSIFICATIONS,
  DEFAULT_CHANNELS,
  DEFAULT_EXTRAS,
  DEFAULT_TEMPLATES,
  EXTRA_FAMILY,
  GROUP_EXTRAS,
  hotelProfile,
  isHotelTable,
  type HotelRow,
  type HotelTable,
} from "./hotel";
import { friendlyError, persistHotel, repriceBooking, type HotelDb } from "./hotel-persist";
import { documentTotals } from "./operations";

const db = (context: { supabase: unknown }) => context.supabase as HotelDb;
const tableSchema = z.custom<HotelTable>(isHotelTable, "Module inconnu");

const ORDER: Partial<Record<HotelTable, [string, boolean]>> = {
  hotel_units: ["code", true],
  hotel_seasons: ["starts_on", true],
  hotel_bookings: ["arrival", false],
  hotel_housekeeping: ["planned_on", false],
  hotel_checks: ["done_on", false],
  hotel_channels: ["name", true],
  hotel_extras: ["name", true],
  hotel_guests: ["name", true],
  hotel_supplies: ["name", true],
  hotel_calendar_links: ["created_at", true],
};

export const listHotel = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ table: tableSchema, companyId: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const [col, asc] = ORDER[data.table] ?? ["created_at", false];
    const { data: rows, error } = await db(context)
      .from(data.table)
      .select("*")
      .eq("company_id", data.companyId)
      .order(col, { ascending: asc });
    if (error) throw new Error(friendlyError(error));
    return (rows ?? []) as HotelRow[];
  });

export const saveHotel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        table: tableSchema,
        companyId: z.string().uuid(),
        id: z.string().uuid().optional(),
        values: z.record(z.string(), z.unknown()),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) =>
    persistHotel(db(context), data.companyId, data.table, data.id, data.values),
  );

export const deleteHotel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ table: tableSchema, companyId: z.string().uuid(), id: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    let bookingId: string | null = null;
    if (data.table === "hotel_bookings") {
      const { data: b } = await s
        .from("hotel_bookings")
        .select("invoice_id,payment_status")
        .eq("company_id", data.companyId)
        .eq("id", data.id)
        .maybeSingle();
      if (b?.invoice_id)
        throw new Error(
          "Ce séjour a une facture : annulez-le (statut « Annulée ») au lieu de le supprimer.",
        );
      if (b && b.payment_status !== "En attente")
        throw new Error(
          "Ce séjour a déjà un paiement : passez-le en « Annulée » au lieu de le supprimer.",
        );
    }
    if (data.table === "hotel_booking_extras") {
      const { data: e } = await s
        .from("hotel_booking_extras")
        .select("booking_id")
        .eq("company_id", data.companyId)
        .eq("id", data.id)
        .maybeSingle();
      bookingId = e?.booking_id ?? null;
    }
    const { error } = await s
      .from(data.table)
      .delete()
      .eq("id", data.id)
      .eq("company_id", data.companyId);
    if (error) throw new Error(friendlyError(error));
    if (bookingId) await repriceBooking(s, data.companyId, bookingId);
    return { ok: true };
  });

const settingsSchema = z.object({
  establishment_name: z.string().max(200),
  activity: z.string().max(200),
  classification: z.enum(CLASSIFICATIONS),
  tourist_tax_mode: z.enum(["par_personne", "pourcentage"]),
  tourist_tax_rate: z.number().min(0).max(0.05),
  tourist_tax_flat: z.number().min(0).max(20),
  tourist_tax_cap: z.number().min(0).max(20).nullable(),
  tourist_tax_additional_rate: z.number().min(0).max(3),
  checkin_time: z.string().regex(/^\d{2}:\d{2}$/),
  checkout_time: z.string().regex(/^\d{2}:\d{2}$/),
  default_deposit: z.number().min(0),
  monthly_revenue_target: z.number().min(0),
  linen_alert_threshold: z.number().int().min(0),
  breakfast_enabled: z.boolean(),
  house_rules: z.string().max(5000),
});
export type HotelSettings = z.infer<typeof settingsSchema>;

/** Réglages de l'établissement ; au premier accès, prépare les canaux, prestations et messages proposés par défaut. */
export const getHotelSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const s = db(context);
    const found = await s
      .from("hotel_settings")
      .select("*")
      .eq("company_id", data.companyId)
      .maybeSingle();
    if (found.error) throw new Error(found.error.message);
    if (found.data) return found.data as HotelSettings & { company_id: string };
    const { data: company } = await s
      .from("companies")
      .select("name,trade_keys")
      .eq("id", data.companyId)
      .maybeSingle();
    // Prestations proposées selon le métier coché (petit-déjeuner pour l'hôtel et les chambres d'hôtes, spa et bois pour les gîtes…).
    const families = hotelProfile((company?.trade_keys as string[] | null) ?? null).extraFamilies;
    const extras = [
      ...DEFAULT_EXTRAS.filter((e) => families.includes(EXTRA_FAMILY[e.name] ?? "confort")),
      ...(families.includes("groupe") ? GROUP_EXTRAS : []),
    ];
    const created = await s
      .from("hotel_settings")
      .insert({ company_id: data.companyId, establishment_name: company?.name ?? "" })
      .select("*")
      .single();
    if (created.error) throw new Error(created.error.message);
    const seed = async (table: string, rows: Record<string, unknown>[]) => {
      const { count } = await s
        .from(table)
        .select("id", { count: "exact", head: true })
        .eq("company_id", data.companyId);
      if (!count)
        await s.from(table).insert(rows.map((r) => ({ ...r, company_id: data.companyId })));
    };
    await seed("hotel_channels", DEFAULT_CHANNELS);
    if (extras.length) await seed("hotel_extras", extras);
    await seed("hotel_message_templates", DEFAULT_TEMPLATES);
    return created.data as HotelSettings & { company_id: string };
  });

export const saveHotelSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: z.string().uuid(), values: settingsSchema }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const { data: row, error } = await db(context)
      .from("hotel_settings")
      .upsert({ company_id: data.companyId, ...data.values })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row as HotelSettings & { company_id: string };
  });

/** Recalcule tous les séjours à venir (après un changement de grille, de saison ou de taxe). Les séjours terminés restent figés. */
export const repriceUpcoming = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const s = db(context);
    const today = new Date().toISOString().slice(0, 10);
    const { data: rows, error } = await s
      .from("hotel_bookings")
      .select("id")
      .eq("company_id", data.companyId)
      .gte("arrival", today)
      .is("invoice_id", null)
      .in("status", ["Option", "Confirmée"]);
    if (error) throw new Error(error.message);
    for (const r of rows ?? []) await repriceBooking(s, data.companyId, r.id);
    return { count: (rows ?? []).length };
  });

/**
 * Facture de séjour en un clic : BROUILLON dans le module Factures (numéro définitif à l'émission).
 * Hébergement, ménage et extras au taux choisi (0 % si exonéré ou en franchise, 10 % pour la para-hôtellerie
 * assujettie) ; taxe de séjour à 0 %, collectée pour le compte de la commune.
 */
export const createStayInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        bookingId: z.string().uuid(),
        vatRate: z.union([z.literal(0), z.literal(10)]),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    const { data: b, error } = await s
      .from("hotel_bookings")
      .select("*")
      .eq("company_id", data.companyId)
      .eq("id", data.bookingId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!b) throw new Error("Séjour introuvable.");
    if (b.invoice_id) throw new Error("Ce séjour a déjà sa facture.");
    if (b.status === "Annulée" || b.status === "No-show")
      throw new Error("Séjour annulé : pas de facture de séjour.");
    const [{ data: unit }, { data: extras }] = await Promise.all([
      s.from("hotel_units").select("name").eq("id", b.unit_id).maybeSingle(),
      s
        .from("hotel_booking_extras")
        .select("label,quantity,unit_price")
        .eq("company_id", data.companyId)
        .eq("booking_id", b.id),
    ]);
    const fr = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("fr-FR");
    const base = { progress: 100, previousProgress: 0 };
    const vat = data.vatRate as 0 | 10;
    // Les prix affichés aux voyageurs sont TTC : la facture porte le HT correspondant.
    const ht = (ttc: number) => Math.round((Number(ttc) / (1 + vat / 100)) * 100) / 100;
    const nights = Number(b.nights);
    const lines = [
      {
        ...base,
        name: `Hébergement — ${unit?.name ?? ""} — ${nights} nuit${nights > 1 ? "s" : ""} du ${fr(b.arrival)} au ${fr(b.departure)}`.slice(
          0,
          300,
        ),
        unit: "séjour",
        quantity: 1,
        unitPrice: ht(b.nights_amount),
        vatRate: vat,
      },
      ...(Number(b.cleaning_fee) > 0
        ? [
            {
              ...base,
              name: "Forfait ménage & linge de fin de séjour",
              unit: "forfait",
              quantity: 1,
              unitPrice: ht(b.cleaning_fee),
              vatRate: vat,
            },
          ]
        : []),
      ...((extras ?? []) as { label: string; quantity: number; unit_price: number }[]).map((e) => ({
        ...base,
        name: e.label,
        unit: "u",
        quantity: Number(e.quantity),
        unitPrice: ht(e.unit_price),
        vatRate: vat,
      })),
      ...(Number(b.tourist_tax) > 0 && !b.tourist_tax_collected_by_channel
        ? [
            {
              ...base,
              name: "Taxe de séjour collectée pour le compte de la commune",
              unit: "forfait",
              quantity: 1,
              unitPrice: Number(b.tourist_tax),
              vatRate: 0 as const,
            },
          ]
        : []),
    ];
    const totals = documentTotals(lines, 0, 0, 0);

    const payer = String(b.guest_name || "Voyageur").trim();
    let clientId: string | null = null;
    const { data: same } = await s
      .from("clients")
      .select("id")
      .eq("company_id", data.companyId)
      .ilike("name", payer)
      .limit(1);
    if (same?.[0]) clientId = String(same[0].id);
    else {
      const created = await s
        .from("clients")
        .insert({
          company_id: data.companyId,
          name: payer,
          notes: `Voyageur — séjour ${b.ref}`,
          client_type: "particulier",
          material_markup: 0,
        })
        .select("id")
        .single();
      if (created.error) throw new Error(created.error.message);
      clientId = String(created.data.id);
    }
    const inserted = await s
      .from("invoices")
      .insert({
        company_id: data.companyId,
        client_id: clientId,
        project_id: null,
        name: `Séjour ${b.ref} — ${payer}`.slice(0, 200),
        lines,
        total_ht: totals.monthHT,
        vat_amount: totals.totalVAT,
        total_ttc: totals.grossTTC,
        payable_ttc: totals.payableTTC,
        retention_rate: 0,
        prorata_rate: 0,
        advance_ht: 0,
        tva_rate: vat,
        status: "Brouillon",
        due_date: b.arrival,
        order_reference: String(b.ref).slice(0, 60),
        notes:
          vat === 0
            ? "Exonération de TVA : location meublée à usage d'habitation (art. 261 D 4° du CGI), ou TVA non applicable (art. 293 B du CGI) selon votre régime. Taxe de séjour collectée pour le compte de la commune."
            : "Prestations para-hôtelières soumises à la TVA au taux de 10 %. Taxe de séjour collectée pour le compte de la commune, hors champ de la TVA.",
        number: `BROUILLON-${crypto.randomUUID().slice(0, 12).toUpperCase()}`,
      })
      .select("id")
      .single();
    if (inserted.error) throw new Error(inserted.error.message);
    const link = await s
      .from("hotel_bookings")
      .update({ invoice_id: inserted.data.id })
      .eq("company_id", data.companyId)
      .eq("id", b.id);
    if (link.error)
      throw new Error(`Facture créée, mais liaison impossible : ${link.error.message}`);
    return { invoiceId: String(inserted.data.id), totalTtc: totals.grossTTC };
  });

/** « Synchroniser maintenant » : relit les calendriers des plateformes de l'établissement. */
export const syncCalendarsNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const { syncLinks } = await import("./hotel-ical.server");
    const results = await syncLinks(db(context), data.companyId);
    return {
      links: results.length,
      created: results.reduce((a, r) => a + r.created, 0),
      moved: results.reduce((a, r) => a + r.moved, 0),
      cancelled: results.reduce((a, r) => a + r.cancelled, 0),
      errors: results.filter((r) => r.status === "Erreur").length,
      conflicts: results.reduce((a, r) => a + r.conflicts.length, 0),
    };
  });
