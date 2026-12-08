import type { MyPlanningItem } from "./employee-space.functions";

/** Range les chantiers d'un salarié : en cours, à venir, passés récents, sans date. `today` au format AAAA-MM-JJ. */
export function groupMyPlanning(items: readonly MyPlanningItem[], today: string) {
  const byStart = (a: MyPlanningItem, b: MyPlanningItem) => (a.start ?? "").localeCompare(b.start ?? "") || a.name.localeCompare(b.name);
  const dated = items.filter((i) => i.start && i.end);
  return {
    current: dated.filter((i) => i.start! <= today && i.end! >= today).sort(byStart),
    upcoming: dated.filter((i) => i.start! > today).sort(byStart),
    undated: items.filter((i) => !i.start || !i.end).sort(byStart),
    // Chantiers terminés depuis moins de 7 jours : utiles pour finir un pointage ou un compte rendu.
    recent: dated.filter((i) => i.end! < today && i.end! >= new Date(Date.parse(`${today}T12:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10)).sort(byStart),
  };
}

/** Semaines (lundi → dimanche) d'un mois, en dates AAAA-MM-JJ ; les jours hors mois sont inclus pour compléter les semaines. */
export function monthGrid(year: number, month: number): string[][] {
  const first = new Date(Date.UTC(year, month, 1)), lead = (first.getUTCDay() + 6) % 7, count = Math.ceil((lead + new Date(Date.UTC(year, month + 1, 0)).getUTCDate()) / 7);
  const start = Date.UTC(year, month, 1 - lead);
  return Array.from({ length: count }, (_, w) => Array.from({ length: 7 }, (_, d) => new Date(start + (w * 7 + d) * 86_400_000).toISOString().slice(0, 10)));
}
/** Chantiers actifs un jour donné. */
export function itemsOnDay(items: readonly MyPlanningItem[], day: string): MyPlanningItem[] {
  return items.filter((i) => i.start && i.end && i.start <= day && i.end >= day);
}
