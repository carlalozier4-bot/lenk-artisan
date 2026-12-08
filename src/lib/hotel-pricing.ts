/**
 * LENK OS Hôtellerie : moteur de prix d'un séjour et indicateurs d'occupation.
 * Fonctions pures (testées), partagées entre le serveur (qui fige les montants) et l'écran (aperçu).
 *
 * Règles reprises du classeur « LENK OS ERP — Hôtellerie & Gîtes », complétées :
 * - prix nuit par nuit selon la saison datée (priorité la plus haute en cas de chevauchement),
 *   sinon prix de base de l'hébergement ; un prix imposé sur la réservation l'emporte ;
 * - forfait ménage de l'hébergement ;
 * - taxe de séjour : tarif fixe par personne majeure et par nuit (hébergement classé) ou pourcentage
 *   du prix par personne et par nuit (non classé), plafonné, + taxe additionnelle départementale ;
 *   les mineurs sont exonérés ;
 * - commission du canal sur (nuitées + ménage), 0 en direct ;
 * - total payé par le voyageur = nuitées + ménage + extras + taxe de séjour ;
 *   revenu net de l'hébergeur = total − taxe de séjour − commission.
 */

export type Season = {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string;
  priority: number;
  min_nights?: number | null;
};
export type Rate = { unit_id: string; season_id: string; nightly_rate: number };
export type Unit = {
  id: string;
  base_rate: number;
  cleaning_fee: number;
  min_nights?: number | null;
  capacity?: number | null;
};
export type Channel =
  { commission_rate: number; collects_tourist_tax?: boolean | null } | null | undefined;
export type TaxSettings = {
  tourist_tax_mode: "par_personne" | "pourcentage";
  tourist_tax_rate: number;
  tourist_tax_flat: number;
  tourist_tax_cap?: number | null;
  tourist_tax_additional_rate: number;
};
export type ExtraLine = { quantity: number; unit_price: number };

export type NightPrice = { date: string; rate: number; season: string | null };
export type StayQuote = {
  nights: number;
  breakdown: NightPrice[];
  nights_amount: number;
  cleaning_fee: number;
  extras_amount: number;
  tourist_tax: number;
  tourist_tax_collected_by_channel: boolean;
  commission: number;
  total_ttc: number;
  net_amount: number;
  warnings: string[];
};

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const DAY = 86_400_000;
const toUtc = (iso: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error(`Date invalide : ${iso}`);
  const t = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(t)) throw new Error(`Date invalide : ${iso}`);
  return t;
};
const toIso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Nombre de nuits entre l'arrivée et le départ. */
export function nightsBetween(arrival: string, departure: string): number {
  return Math.round((toUtc(departure) - toUtc(arrival)) / DAY);
}

/** Liste des nuits (date de chaque nuit) d'un séjour. */
export function stayNights(arrival: string, departure: string): string[] {
  const n = nightsBetween(arrival, departure);
  if (n <= 0) throw new Error("La date de départ doit être après la date d'arrivée.");
  if (n > 365) throw new Error("Un séjour ne peut pas dépasser 365 nuits.");
  const start = toUtc(arrival);
  return Array.from({ length: n }, (_, i) => toIso(start + i * DAY));
}

/** Saison applicable à une nuit : la priorité la plus haute, puis la plus courte (la plus précise). */
export function seasonFor(date: string, seasons: readonly Season[]): Season | null {
  const hits = seasons.filter((s) => s.starts_on <= date && date <= s.ends_on);
  if (!hits.length) return null;
  return (
    [...hits].sort(
      (a, b) =>
        b.priority - a.priority ||
        nightsBetween(a.starts_on, a.ends_on) - nightsBetween(b.starts_on, b.ends_on),
    )[0] ?? null
  );
}

/** Prix de chaque nuit d'un séjour. */
export function nightlyPrices(
  unit: Unit,
  arrival: string,
  departure: string,
  seasons: readonly Season[],
  rates: readonly Rate[],
  override?: number | null,
): NightPrice[] {
  return stayNights(arrival, departure).map((date) => {
    const season = seasonFor(date, seasons);
    if (override !== null && override !== undefined)
      return { date, rate: round2(override), season: season?.name ?? null };
    const rate = season
      ? rates.find((r) => r.unit_id === unit.id && r.season_id === season.id)
      : undefined;
    return {
      date,
      rate: round2(rate ? Number(rate.nightly_rate) : Number(unit.base_rate)),
      season: season?.name ?? null,
    };
  });
}

/**
 * Taxe de séjour d'un séjour.
 * - par_personne : tarif × personnes majeures × nuits ;
 * - pourcentage : (prix de la nuit ÷ nombre total d'occupants) × taux, plafonné au tarif plafond,
 *   par personne majeure et par nuit (les mineurs comptent dans la division mais ne paient pas).
 * La taxe additionnelle (départementale, régionale) s'ajoute en pourcentage de la taxe communale.
 * Montants à vérifier avec la délibération de la commune.
 */
export function touristTax(
  settings: TaxSettings,
  breakdown: readonly NightPrice[],
  adults: number,
  children: number,
): number {
  const occupants = Math.max(1, adults + children);
  if (adults <= 0 || !breakdown.length) return 0;
  let base = 0;
  if (settings.tourist_tax_mode === "par_personne") {
    base = Number(settings.tourist_tax_flat) * adults * breakdown.length;
  } else {
    const rate = Math.min(0.05, Math.max(0, Number(settings.tourist_tax_rate)));
    const cap =
      settings.tourist_tax_cap === null || settings.tourist_tax_cap === undefined
        ? Infinity
        : Number(settings.tourist_tax_cap);
    for (const night of breakdown) {
      const perPerson = round2(Math.min(cap, (night.rate / occupants) * rate));
      base += perPerson * adults;
    }
  }
  return round2(base * (1 + Math.max(0, Number(settings.tourist_tax_additional_rate))));
}

export type QuoteInput = {
  unit: Unit;
  arrival: string;
  departure: string;
  adults: number;
  children: number;
  seasons: readonly Season[];
  rates: readonly Rate[];
  channel?: Channel;
  tax: TaxSettings;
  extras?: readonly ExtraLine[];
  rateOverride?: number | null;
  cleaningOverride?: number | null;
};

/** Devis complet d'un séjour. */
export function quoteStay(input: QuoteInput): StayQuote {
  const adults = Math.trunc(Number(input.adults));
  const children = Math.trunc(Number(input.children));
  if (!Number.isFinite(adults) || adults < 0 || !Number.isFinite(children) || children < 0)
    throw new Error("Nombre de voyageurs invalide.");
  if (adults + children === 0) throw new Error("Indiquez au moins un voyageur.");
  const breakdown = nightlyPrices(
    input.unit,
    input.arrival,
    input.departure,
    input.seasons,
    input.rates,
    input.rateOverride,
  );
  const warnings: string[] = [];
  const cap = Number(input.unit.capacity ?? 0);
  if (cap > 0 && adults + children > cap)
    warnings.push(`Capacité dépassée : ${adults + children} voyageurs pour ${cap} places.`);
  const minNights = Math.max(
    Number(input.unit.min_nights ?? 1),
    ...breakdown.map((n) =>
      Number(input.seasons.find((s) => s.name === n.season)?.min_nights ?? 1),
    ),
  );
  if (breakdown.length < minNights)
    warnings.push(`Séjour minimum : ${minNights} nuits sur cette période.`);
  const nights_amount = round2(breakdown.reduce((s, n) => s + n.rate, 0));
  const cleaning_fee = round2(Number(input.cleaningOverride ?? input.unit.cleaning_fee ?? 0));
  const extras_amount = round2(
    (input.extras ?? []).reduce((s, e) => s + round2(Number(e.quantity) * Number(e.unit_price)), 0),
  );
  const tourist_tax = touristTax(input.tax, breakdown, adults, children);
  const rate = Math.min(1, Math.max(0, Number(input.channel?.commission_rate ?? 0)));
  const commission = round2((nights_amount + cleaning_fee) * rate);
  const total_ttc = round2(nights_amount + cleaning_fee + extras_amount + tourist_tax);
  const net_amount = round2(total_ttc - tourist_tax - commission);
  return {
    nights: breakdown.length,
    breakdown,
    nights_amount,
    cleaning_fee,
    extras_amount,
    tourist_tax,
    tourist_tax_collected_by_channel: Boolean(input.channel?.collects_tourist_tax),
    commission,
    total_ttc,
    net_amount,
    warnings,
  };
}

/** Prix d'une prestation annexe selon son unité. */
export function extraQuantity(unit: string, nights: number, persons: number): number {
  if (unit === "par nuit") return Math.max(1, nights);
  if (unit === "par personne") return Math.max(1, persons);
  if (unit === "par personne et par nuit") return Math.max(1, nights) * Math.max(1, persons);
  return 1;
}

/* ---------- Occupation, planning et indicateurs ---------- */

export type BookingLite = {
  id: string;
  ref?: string | null;
  unit_id: string;
  arrival: string;
  departure: string;
  status: string;
  guest_name?: string | null;
  nights_amount?: number | null;
  total_ttc?: number | null;
  tourist_tax?: number | null;
  commission?: number | null;
  net_amount?: number | null;
  payment_status?: string | null;
  channel_id?: string | null;
};

export const INACTIVE_STATUSES: readonly string[] = ["Annulée", "No-show"];
export const isActiveBooking = (b: { status: string }) => !INACTIVE_STATUSES.includes(b.status);

/** Deux séjours se chevauchent-ils sur le même hébergement ? (départ le jour de l'arrivée suivante = pas de chevauchement) */
export const overlaps = (a: BookingLite, b: BookingLite) =>
  a.unit_id === b.unit_id && a.id !== b.id && a.arrival < b.departure && b.arrival < a.departure;

/** Séjours actifs en collision (surbooking). */
export function findOverbookings(bookings: readonly BookingLite[]): [BookingLite, BookingLite][] {
  const active = bookings.filter(isActiveBooking);
  const out: [BookingLite, BookingLite][] = [];
  active.forEach((a, i) =>
    active.slice(i + 1).forEach((b) => {
      if (overlaps(a, b)) out.push([a, b]);
    }),
  );
  return out;
}

/** Nuitées d'un séjour comprises dans la période [from, to[ et part du prix correspondante. */
export function nightsInPeriod(b: BookingLite, from: string, to: string): number {
  const start = b.arrival > from ? b.arrival : from;
  const end = b.departure < to ? b.departure : to;
  return end > start ? nightsBetween(start, end) : 0;
}

export type OccupancyKpis = {
  available_nights: number;
  sold_nights: number;
  occupancy: number;
  adr: number;
  revpar: number;
  room_revenue: number;
  gross: number;
  commissions: number;
  tourist_tax: number;
  net: number;
  bookings: number;
  average_stay: number;
  unpaid: number;
};

/**
 * Indicateurs sur une période [from, to[ : taux d'occupation, prix moyen par nuit (ADR), revenu par
 * nuit disponible (RevPAR), CA. Les montants d'un séjour à cheval sur la période sont proratisés aux nuits.
 */
export function occupancyKpis(
  bookings: readonly BookingLite[],
  activeUnits: number,
  from: string,
  to: string,
): OccupancyKpis {
  const days = Math.max(0, nightsBetween(from, to));
  const available_nights = activeUnits * days;
  let sold_nights = 0,
    room_revenue = 0,
    gross = 0,
    commissions = 0,
    tax = 0,
    net = 0,
    count = 0,
    stayNightsTotal = 0,
    unpaid = 0;
  for (const b of bookings.filter(isActiveBooking)) {
    const inside = nightsInPeriod(b, from, to);
    if (!inside) continue;
    const total = Math.max(1, nightsBetween(b.arrival, b.departure));
    const share = inside / total;
    count += 1;
    stayNightsTotal += total;
    sold_nights += inside;
    room_revenue += Number(b.nights_amount ?? 0) * share;
    gross += Number(b.total_ttc ?? 0) * share;
    commissions += Number(b.commission ?? 0) * share;
    tax += Number(b.tourist_tax ?? 0) * share;
    net += Number(b.net_amount ?? 0) * share;
    if (b.payment_status !== "Payée" && b.payment_status !== "Remboursée")
      unpaid += Number(b.total_ttc ?? 0) * share;
  }
  return {
    available_nights,
    sold_nights,
    occupancy: available_nights ? sold_nights / available_nights : 0,
    adr: sold_nights ? round2(room_revenue / sold_nights) : 0,
    revpar: available_nights ? round2(room_revenue / available_nights) : 0,
    room_revenue: round2(room_revenue),
    gross: round2(gross),
    commissions: round2(commissions),
    tourist_tax: round2(tax),
    net: round2(net),
    bookings: count,
    average_stay: count ? Math.round((stayNightsTotal / count) * 10) / 10 : 0,
    unpaid: round2(unpaid),
  };
}

export type PlanningCell = { booking: BookingLite | null; conflict: boolean; arrival: boolean };

/** Grille du planning mensuel : une ligne par hébergement, une colonne par nuit. */
export function planningGrid(
  unitIds: readonly string[],
  bookings: readonly BookingLite[],
  year: number,
  month: number,
): { days: string[]; rows: Record<string, PlanningCell[]>; occupiedPerDay: number[] } {
  const first = Date.UTC(year, month - 1, 1);
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const days = Array.from({ length: count }, (_, i) => toIso(first + i * DAY));
  const active = bookings.filter(isActiveBooking);
  const rows: Record<string, PlanningCell[]> = {};
  const occupiedPerDay = days.map(() => 0);
  for (const unit of unitIds) {
    rows[unit] = days.map((d, i) => {
      const hits = active.filter((b) => b.unit_id === unit && b.arrival <= d && d < b.departure);
      if (hits.length) occupiedPerDay[i] = (occupiedPerDay[i] ?? 0) + 1;
      return {
        booking: hits[0] ?? null,
        conflict: hits.length > 1,
        arrival: hits.some((b) => b.arrival === d),
      };
    });
  }
  return { days, rows, occupiedPerDay };
}

/** Bordereau trimestriel de taxe de séjour : à reverser par l'hébergeur (hors part collectée par les plateformes). */
export function touristTaxReturn(
  bookings: readonly (BookingLite & {
    tourist_tax_collected_by_channel?: boolean | null;
    adults?: number | null;
  })[],
  year: number,
): {
  quarter: number;
  label: string;
  nights: number;
  collected_direct: number;
  collected_by_channel: number;
  due_on: string;
}[] {
  const labels = [
    "Trimestre 1 (janv.–mars)",
    "Trimestre 2 (avr.–juin)",
    "Trimestre 3 (juil.–sept.)",
    "Trimestre 4 (oct.–déc.)",
  ];
  const dues = [`${year}-04-30`, `${year}-07-31`, `${year}-10-31`, `${year + 1}-01-31`];
  return labels.map((label, q) => {
    const from = `${year}-${String(q * 3 + 1).padStart(2, "0")}-01`;
    const to = q === 3 ? `${year + 1}-01-01` : `${year}-${String(q * 3 + 4).padStart(2, "0")}-01`;
    let nights = 0,
      direct = 0,
      channel = 0;
    for (const b of bookings.filter(isActiveBooking)) {
      const inside = nightsInPeriod(b, from, to);
      if (!inside) continue;
      const share = inside / Math.max(1, nightsBetween(b.arrival, b.departure));
      nights += inside;
      const t = Number(b.tourist_tax ?? 0) * share;
      if (b.tourist_tax_collected_by_channel) channel += t;
      else direct += t;
    }
    return {
      quarter: q + 1,
      label,
      nights,
      collected_direct: round2(direct),
      collected_by_channel: round2(channel),
      due_on: dues[q] ?? "",
    };
  });
}

/** Référence d'une réservation : RES-AAAAMMJJ-NNN (comme le classeur). */
export function bookingRef(arrival: string, existing: readonly string[]): string {
  const prefix = `RES-${arrival.replaceAll("-", "")}-`;
  const max = existing
    .filter((r) => r.startsWith(prefix))
    .reduce((m, r) => Math.max(m, Number(r.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}

/** Statut de fidélité d'un voyageur (classeur : ⭐ dès 2 séjours). */
export const loyaltyOf = (stays: number) =>
  stays >= 3
    ? "Ambassadeur"
    : stays >= 2
      ? "Voyageur fidèle"
      : stays === 1
        ? "Nouveau voyageur"
        : "Prospect";
