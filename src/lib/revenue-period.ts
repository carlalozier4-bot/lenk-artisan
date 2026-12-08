/** Chiffre d'affaires HT par période (mois calendaires, fuseau Paris), avec comparaison à la période précédente. */
export type PeriodKey = "1m" | "3m" | "6m" | "12m" | "all";
export const PERIODS: { key: PeriodKey; label: string; months: number | null }[] = [
  { key: "1m", label: "Mois en cours", months: 1 }, { key: "3m", label: "3 mois", months: 3 }, { key: "6m", label: "6 mois", months: 6 },
  { key: "12m", label: "1 an", months: 12 }, { key: "all", label: "Depuis le début", months: null },
];
export type InvoiceLike = { issue_date?: unknown; total_ht?: unknown; status?: string | undefined };
const CANCELLED = ["Annulée", "Annulé"];
const monthIndex = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
const ymOf = (idx: number) => `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
export const MONTHS_FR = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
export const monthLabel = (ym: string) => `${MONTHS_FR[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;

/** Total HT facturé par mois (factures émises, hors annulées). */
export function monthlyRevenue(rows: InvoiceLike[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) {
    const d = typeof r.issue_date === "string" ? r.issue_date.slice(0, 7) : "";
    if (!/^\d{4}-\d{2}$/.test(d) || CANCELLED.includes(r.status ?? "")) continue;
    m.set(d, (m.get(d) ?? 0) + Number(r.total_ht ?? 0));
  }
  return m;
}

export type PeriodResult = { total: number; previous: number | null; deltaPct: number | null; buckets: { ym: string; label: string; value: number }[]; from: string; to: string };
/** `nowYm` = mois courant (AAAA-MM). 3/6/12 mois = mois en cours + les précédents. « Depuis le début » démarre au premier mois facturé. */
export function revenueForPeriod(rows: InvoiceLike[], key: PeriodKey, nowYm: string): PeriodResult {
  const byMonth = monthlyRevenue(rows), now = monthIndex(nowYm);
  const spec = PERIODS.find((p) => p.key === key)!;
  const firstIdx = byMonth.size ? Math.min(...[...byMonth.keys()].map(monthIndex)) : now;
  const n = spec.months ?? Math.max(1, now - Math.min(firstIdx, now) + 1), start = now - n + 1;
  const sum = (a: number, b: number) => { let t = 0; for (let i = a; i <= b; i++) t += byMonth.get(ymOf(i)) ?? 0; return t; };
  const total = sum(start, now);
  const previous = spec.months === null ? null : sum(start - n, start - 1);
  const deltaPct = previous === null || previous <= 0 ? null : (total - previous) / previous;
  const buckets = Array.from({ length: n }, (_, i) => { const ym = ymOf(start + i); return { ym, label: monthLabel(ym), value: byMonth.get(ym) ?? 0 }; });
  return { total, previous, deltaPct, buckets, from: ymOf(start), to: nowYm };
}
