import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { MyPlanningItem } from "@/lib/employee-space.functions";
import { groupMyPlanning, itemsOnDay, monthGrid } from "@/lib/my-planning";

const COLORS = ["bg-emerald-700", "bg-amber-600", "bg-stone-600", "bg-rose-700", "bg-violet-700", "bg-teal-600", "bg-orange-700", "bg-lime-800"];
const colorOf = (id: string) => COLORS[Array.from(id).reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length]!;
const frLong = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const frShort = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });

/** Calendrier du mois du salarié : ses chantiers par jour, détail du jour choisi, puis la liste (en cours, à venir, à confirmer). */
export function MyCalendar({ items }: { items: MyPlanningItem[] }) {
  const today = new Date().toISOString().slice(0, 10);
  const [month, setMonth] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 })), [day, setDay] = useState(today);
  const weeks = monthGrid(month.y, month.m), title = new Date(Date.UTC(month.y, month.m, 1, 12)).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const go = (delta: number) => { const d = new Date(Date.UTC(month.y, month.m + delta, 1)); setMonth({ y: d.getUTCFullYear(), m: d.getUTCMonth() }); };
  const g = groupMyPlanning(items, today), onDay = itemsOnDay(items, day);
  const range = (i: MyPlanningItem) => (i.start && i.end ? `${frShort(i.start)} → ${frShort(i.end)}` : "Dates à confirmer");
  const card = (i: MyPlanningItem) => <li key={i.id} className="rounded-md border p-3 text-sm"><p className="flex items-center gap-2 font-medium"><span className={`h-2.5 w-2.5 rounded-full ${colorOf(i.id)}`} />{i.name}</p><p className="text-muted-foreground">{range(i)}</p>{i.address && <p className="text-muted-foreground">{i.address}</p>}</li>;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Button size="sm" variant="outline" onClick={() => go(-1)} aria-label="Mois précédent">←</Button>
        <strong className="text-base capitalize">{title}</strong>
        <Button size="sm" variant="outline" onClick={() => go(1)} aria-label="Mois suivant">→</Button>
      </div>
      <div className="overflow-hidden rounded-md border text-xs" role="grid" aria-label={`Calendrier ${title}`}>
        <div className="grid grid-cols-7 border-b bg-muted/40 text-center font-medium text-muted-foreground">{["L", "M", "M", "J", "V", "S", "D"].map((d, i) => <div key={i} className="py-1">{d}</div>)}</div>
        {weeks.map((w) => <div key={w[0]} className="grid grid-cols-7 border-b last:border-b-0">
          {w.map((d) => {
            const list = itemsOnDay(items, d), out = Number(d.slice(5, 7)) - 1 !== month.m, sel = d === day;
            return <button key={d} type="button" role="gridcell" aria-selected={sel} aria-label={`${frLong(d)}${list.length ? `, ${list.length} chantier${list.length > 1 ? "s" : ""}` : ""}`} onClick={() => setDay(d)} className={`flex min-h-14 flex-col items-center gap-0.5 border-r p-1 last:border-r-0 ${out ? "bg-muted/30 text-muted-foreground" : ""} ${sel ? "bg-accent" : ""}`}>
              <span className={`flex h-5 w-5 items-center justify-center rounded-full ${d === today ? "bg-primary font-bold text-primary-foreground" : ""}`}>{Number(d.slice(8, 10))}</span>
              <span className="flex flex-wrap justify-center gap-0.5">{list.slice(0, 4).map((i) => <span key={i.id} className={`h-1.5 w-1.5 rounded-full ${colorOf(i.id)}`} />)}</span>
            </button>;
          })}
        </div>)}
      </div>
      <section aria-live="polite" className="space-y-2"><h3 className="text-sm font-semibold capitalize">{frLong(day)}</h3>
        {onDay.length ? <ul className="space-y-2">{onDay.map(card)}</ul> : <p className="text-sm text-muted-foreground">Aucun chantier ce jour-là.</p>}</section>
      {[["En cours", g.current], ["À venir", g.upcoming], ["Dates à confirmer", g.undated], ["Terminés récemment", g.recent]].map(([t, list]) => (list as MyPlanningItem[]).length ? <section key={t as string}><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t as string}</h3><ul className="space-y-2">{(list as MyPlanningItem[]).map(card)}</ul></section> : null)}
      {items.length === 0 && <p className="text-sm text-muted-foreground">Aucun chantier ne vous est affecté pour le moment.</p>}
    </div>
  );
}
