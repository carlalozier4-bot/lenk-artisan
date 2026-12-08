import {
  HOTEL_DEFAULTS,
  HOTEL_FIELDS,
  type HotelCell,
  type HotelKey,
  type HotelRow,
  type HotelTable,
} from "./hotel";

type Values = Partial<Record<HotelKey, HotelCell>>;
import { bookingRef, extraQuantity, quoteStay, type TaxSettings } from "./hotel-pricing";
import { safeCalendarUrl } from "./hotel-ical";

/* Accès non typé aux tables hotel_* (types Supabase à régénérer) ; colonnes filtrées par HOTEL_FIELDS. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- voir ci-dessus
export type HotelDb = { from: (t: string) => any };

/** Convertit les valeurs du formulaire selon le type de chaque champ ; ignore toute colonne non déclarée. */
export function cleanHotel(table: HotelTable, input: Record<string, unknown>): Values {
  const out: Record<string, HotelCell> = {};
  for (const f of HOTEL_FIELDS[table]) {
    if (!(f.key in input)) continue;
    const raw = input[f.key];
    const empty = raw === null || raw === undefined || raw === "";
    let v: HotelCell;
    switch (f.kind) {
      case "number":
      case "money":
        v = empty ? null : Number(String(raw).replace(",", "."));
        if (v !== null && !Number.isFinite(v)) throw new Error(`${f.label} : nombre invalide.`);
        if (v !== null && v < 0)
          throw new Error(`${f.label} : la valeur ne peut pas être négative.`);
        break;
      case "percent":
        v = empty ? null : Number(String(raw).replace(",", ".")) / 100;
        if (v !== null && (!Number.isFinite(v) || v < 0 || v > 1))
          throw new Error(`${f.label} : pourcentage entre 0 et 100.`);
        break;
      case "bool":
        v = raw === true || raw === "on" || raw === "true";
        break;
      case "date":
        v = empty ? null : String(raw).slice(0, 10);
        if (v !== null && !/^\d{4}-\d{2}-\d{2}$/.test(v))
          throw new Error(`${f.label} : date invalide.`);
        break;
      default:
        v = empty ? (f.kind === "ref" ? null : "") : String(raw).trim();
    }
    if (f.required && (v === null || v === "")) throw new Error(`${f.label} est obligatoire.`);
    const fallback = HOTEL_DEFAULTS[table]?.[f.key];
    if (v === null && fallback !== undefined) v = fallback;
    out[f.key] = v;
  }
  return out as Values;
}

const must = <T>(r: { data: T; error: { message: string; code?: string } | null }): T => {
  if (r.error) throw new Error(friendlyError(r.error));
  return r.data;
};

/** Messages lisibles pour les contraintes de la base. */
export function friendlyError(e: { message: string; code?: string }): string {
  if (e.code === "23P01" || e.message.includes("hotel_bookings_no_overlap"))
    return "Surbooking évité : cet hébergement est déjà réservé sur au moins une de ces nuits.";
  if (e.code === "23505") return "Cette référence existe déjà.";
  if (e.message.includes("departure") && e.message.includes("check"))
    return "La date de départ doit être après la date d'arrivée.";
  return e.message;
}

export const DEFAULT_TAX: TaxSettings = {
  tourist_tax_mode: "pourcentage",
  tourist_tax_rate: 0.05,
  tourist_tax_flat: 0,
  tourist_tax_cap: null,
  tourist_tax_additional_rate: 0.1,
};

/** Recalcule et fige tous les montants d'une réservation (prix des nuits, ménage, extras, taxe, commission). */
export async function priceBooking(db: HotelDb, companyId: string, v: Values, bookingId?: string) {
  const unit = must(
    await db
      .from("hotel_units")
      .select("*")
      .eq("company_id", companyId)
      .eq("id", v.unit_id)
      .maybeSingle(),
  ) as HotelRow | null;
  if (!unit) throw new Error("Hébergement introuvable.");
  const [seasons, rates, settings, channel, extras] = await Promise.all([
    db.from("hotel_seasons").select("*").eq("company_id", companyId),
    db.from("hotel_rates").select("*").eq("company_id", companyId).eq("unit_id", unit.id),
    db.from("hotel_settings").select("*").eq("company_id", companyId).maybeSingle(),
    v.channel_id
      ? db
          .from("hotel_channels")
          .select("*")
          .eq("company_id", companyId)
          .eq("id", v.channel_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    bookingId
      ? db
          .from("hotel_booking_extras")
          .select("quantity,unit_price")
          .eq("company_id", companyId)
          .eq("booking_id", bookingId)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const s = (must(settings) as HotelRow | null) ?? null;
  const tax: TaxSettings = s
    ? {
        tourist_tax_mode: s.tourist_tax_mode === "par_personne" ? "par_personne" : "pourcentage",
        tourist_tax_rate: Number(s.tourist_tax_rate),
        tourist_tax_flat: Number(s.tourist_tax_flat),
        tourist_tax_cap: s.tourist_tax_cap === null ? null : Number(s.tourist_tax_cap),
        tourist_tax_additional_rate: Number(s.tourist_tax_additional_rate),
      }
    : DEFAULT_TAX;
  const ch = must(channel) as HotelRow | null;
  const q = quoteStay({
    unit: {
      id: unit.id,
      base_rate: Number(unit.base_rate),
      cleaning_fee: Number(unit.cleaning_fee),
      min_nights: Number(unit.min_nights ?? 1),
      capacity: Number(unit.capacity ?? 0),
    },
    arrival: String(v.arrival),
    departure: String(v.departure),
    adults: Number(v.adults ?? 0),
    children: Number(v.children ?? 0),
    seasons: (must(seasons) as HotelRow[]).map((x) => ({
      id: x.id,
      name: String(x.name),
      starts_on: String(x.starts_on),
      ends_on: String(x.ends_on),
      priority: Number(x.priority),
      min_nights: x.min_nights === null ? null : Number(x.min_nights),
    })),
    rates: (must(rates) as HotelRow[]).map((x) => ({
      unit_id: String(x.unit_id),
      season_id: String(x.season_id),
      nightly_rate: Number(x.nightly_rate),
    })),
    channel: ch
      ? {
          commission_rate: Number(ch.commission_rate),
          collects_tourist_tax: Boolean(ch.collects_tourist_tax),
        }
      : null,
    tax,
    extras: (must(extras) as HotelRow[]).map((x) => ({
      quantity: Number(x.quantity),
      unit_price: Number(x.unit_price),
    })),
    rateOverride:
      v.rate_override === null || v.rate_override === undefined ? null : Number(v.rate_override),
  });
  const deposit = unit.deposit_amount ?? s?.default_deposit ?? 0;
  return { quote: q, unit, defaultDeposit: Number(deposit) };
}

/** Enregistre une ligne hotel_* avec les règles métier (calculs figés côté serveur). */
export async function persistHotel(
  db: HotelDb,
  companyId: string,
  table: HotelTable,
  id: string | undefined,
  input: Record<string, unknown>,
): Promise<HotelRow> {
  const v = cleanHotel(table, input);
  let warnings: string[] = [];

  if (table === "hotel_bookings") {
    if (v.guest_id && !v.guest_name) {
      const g = must(
        await db
          .from("hotel_guests")
          .select("name")
          .eq("company_id", companyId)
          .eq("id", v.guest_id)
          .maybeSingle(),
      ) as { name: string } | null;
      v.guest_name = g?.name ?? "";
    }
    if (!v.guest_name && !v.guest_id)
      throw new Error("Indiquez le voyageur (fichier voyageurs ou nom affiché).");
    const { quote, defaultDeposit } = await priceBooking(db, companyId, v, id);
    warnings = quote.warnings;
    Object.assign(v, {
      nights_amount: quote.nights_amount,
      cleaning_fee: quote.cleaning_fee,
      extras_amount: quote.extras_amount,
      tourist_tax: quote.tourist_tax,
      tourist_tax_collected_by_channel: quote.tourist_tax_collected_by_channel,
      commission: quote.commission,
      total_ttc: quote.total_ttc,
      net_amount: quote.net_amount,
    });
    if (v.security_deposit === null || v.security_deposit === undefined)
      v.security_deposit = defaultDeposit;
    if (!id) {
      const existing = must(
        await db.from("hotel_bookings").select("ref").eq("company_id", companyId),
      ) as { ref: string }[];
      v.ref = bookingRef(
        String(v.arrival),
        existing.map((r) => r.ref),
      );
    }
  }

  if (table === "hotel_booking_extras") {
    const booking = must(
      await db
        .from("hotel_bookings")
        .select("id,nights,adults,children")
        .eq("company_id", companyId)
        .eq("id", v.booking_id)
        .maybeSingle(),
    ) as HotelRow | null;
    if (!booking) throw new Error("Séjour introuvable.");
    if (v.extra_id) {
      const ex = must(
        await db
          .from("hotel_extras")
          .select("*")
          .eq("company_id", companyId)
          .eq("id", v.extra_id)
          .maybeSingle(),
      ) as HotelRow | null;
      if (ex) {
        if (!v.label) v.label = String(ex.name);
        if (v.unit_price === null || v.unit_price === undefined) v.unit_price = Number(ex.price);
        if (v.quantity === null || v.quantity === undefined)
          v.quantity = extraQuantity(
            String(ex.unit),
            Number(booking.nights),
            Number(booking.adults) + Number(booking.children),
          );
      }
    }
    if (!v.label) throw new Error("Indiquez la prestation (catalogue ou libellé).");
    if (v.quantity === null || v.quantity === undefined) v.quantity = 1;
    if (v.unit_price === null || v.unit_price === undefined) v.unit_price = 0;
  }

  if (
    table === "hotel_seasons" &&
    v.starts_on &&
    v.ends_on &&
    String(v.ends_on) < String(v.starts_on)
  )
    throw new Error("La fin de saison doit être après son début.");

  const query = id
    ? db.from(table).update(v).eq("company_id", companyId).eq("id", id).select("*").single()
    : db
        .from(table)
        .insert({ ...v, company_id: companyId })
        .select("*")
        .single();
  const row = must(await query) as HotelRow;

  if (table === "hotel_booking_extras") await repriceBooking(db, companyId, String(row.booking_id));
  return warnings.length ? { ...row, _warnings: warnings.join(" ") } : row;
}

/** Recalcule une réservation existante (après ajout ou retrait d'une prestation). */
export async function repriceBooking(db: HotelDb, companyId: string, bookingId: string) {
  const b = must(
    await db
      .from("hotel_bookings")
      .select("*")
      .eq("company_id", companyId)
      .eq("id", bookingId)
      .maybeSingle(),
  ) as HotelRow | null;
  if (!b) return;
  const { quote } = await priceBooking(db, companyId, b, bookingId);
  must(
    await db
      .from("hotel_bookings")
      .update({
        nights_amount: quote.nights_amount,
        cleaning_fee: quote.cleaning_fee,
        extras_amount: quote.extras_amount,
        tourist_tax: quote.tourist_tax,
        commission: quote.commission,
        total_ttc: quote.total_ttc,
        net_amount: quote.net_amount,
      })
      .eq("company_id", companyId)
      .eq("id", bookingId),
  );
}
