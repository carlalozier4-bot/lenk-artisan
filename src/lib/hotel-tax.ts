/** Taxe de séjour à reverser à la commune (pur, sans accès base) : périodes selon la périodicité, montants, échéances et état. */
import { isActiveBooking, nightsBetween, nightsInPeriod, round2, type BookingLite } from "./hotel-pricing";

export const PERIODICITIES = ["mensuelle", "trimestrielle", "semestrielle", "annuelle"] as const;
export type Periodicity = (typeof PERIODICITIES)[number];
const STEP: Record<Periodicity, number> = { mensuelle: 1, trimestrielle: 3, semestrielle: 6, annuelle: 12 };
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const pad = (n: number) => String(n).padStart(2, "0");
const firstOf = (y: number, m0: number) => `${y + Math.floor(m0 / 12)}-${pad((m0 % 12) + 1)}-01`;
export const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

export type TaxPeriod = { start: string; end: string; label: string; due: string };
/** Périodes de l'année : `end` est exclusive (1er jour de la période suivante) ; l'échéance indicative suit la fin de période de `deadlineDays` jours. */
export function taxPeriods(p: Periodicity, year: number, deadlineDays: number): TaxPeriod[] {
  const step = STEP[p], out: TaxPeriod[] = [];
  for (let m = 0; m < 12; m += step) {
    const start = firstOf(year, m), end = firstOf(year, m + step);
    const label = p === "mensuelle" ? `${MONTHS[m]![0]!.toUpperCase()}${MONTHS[m]!.slice(1)} ${year}` : p === "annuelle" ? `Année ${year}` : p === "trimestrielle" ? `Trimestre ${m / 3 + 1} (${MONTHS[m]!.slice(0, 4)}.–${MONTHS[m + 2]!.slice(0, 4)}.) ${year}` : `Semestre ${m / 6 + 1} ${year}`;
    out.push({ start, end, label, due: addDays(end, deadlineDays - 1) });
  }
  return out;
}

type TaxBooking = BookingLite & { tourist_tax_collected_by_channel?: boolean | null };
export type TaxLine = TaxPeriod & { nights: number; direct: number; channel: number };
export function taxLines(bookings: readonly TaxBooking[], p: Periodicity, year: number, deadlineDays: number): TaxLine[] {
  return taxPeriods(p, year, deadlineDays).map((per) => {
    let nights = 0, direct = 0, channel = 0;
    for (const b of bookings.filter(isActiveBooking)) {
      const inside = nightsInPeriod(b, per.start, per.end);
      if (!inside) continue;
      const t = Number(b.tourist_tax ?? 0) * (inside / Math.max(1, nightsBetween(b.arrival, b.departure)));
      nights += inside;
      if (b.tourist_tax_collected_by_channel) channel += t; else direct += t;
    }
    return { ...per, nights, direct: round2(direct), channel: round2(channel) };
  });
}

export type FilingStatus = "À déclarer" | "Déclarée" | "Reversée";
export type TaxState = "en_cours" | "a_declarer" | "en_retard" | "declaree" | "reversee" | "rien";
/** « en_cours » : la période n'est pas terminée ; « a_declarer » : terminée, avant l'échéance ; « en_retard » : échéance dépassée sans reversement. */
export function taxState(line: TaxLine, filing: { status: FilingStatus } | undefined, today: string): TaxState {
  if (filing?.status === "Reversée") return "reversee";
  if (line.direct < 0.005 && !filing) return "rien";
  if (filing?.status === "Déclarée") return today > line.due ? "en_retard" : "declaree";
  if (today < line.end) return "en_cours";
  return today > line.due ? "en_retard" : "a_declarer";
}
export const TAX_LABEL: Record<TaxState, string> = { en_cours: "Période en cours", a_declarer: "À déclarer et reverser", en_retard: "En retard", declaree: "Déclarée, à reverser", reversee: "Reversée", rien: "Rien à reverser" };

/** Taxe perçue directement et pas encore reversée, sur toutes les périodes déjà commencées. */
export function remainingToPay(lines: readonly TaxLine[], filings: ReadonlyMap<string, { status: FilingStatus }>, today: string): number {
  return round2(lines.filter((l) => l.start <= today && filings.get(l.start)?.status !== "Reversée").reduce((a, l) => a + l.direct, 0));
}

/** Rappel par e-mail utile ? Période terminée, pas reversée, échéance dans moins de 10 jours ou dépassée, au plus une fois par semaine. */
export function reminderNeeded(state: TaxState, due: string, today: string, lastOn: string | null): boolean {
  if (state !== "a_declarer" && state !== "en_retard" && state !== "declaree") return false;
  if (daysBetween(today, due) > 10) return false;
  return !lastOn || daysBetween(lastOn, today) >= 7;
}
