import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Row } from "@/lib/immo";

const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hour = (iso: unknown) =>
  new Date(String(iso)).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** Calendrier mois par mois des rendez-vous (lundi en premier) ; un clic sur un jour en affiche le détail. */
export function MonthCalendar({ rows }: { rows: Row[] }) {
  const now = new Date();
  const [cursor, setCursor] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
  const [picked, setPicked] = useState(keyOf(now));
  const byDay = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of rows) {
      if (!r.starts_at || r.status === "Annulé") continue;
      const k = keyOf(new Date(String(r.starts_at)));
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    for (const list of m.values())
      list.sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
    return m;
  }, [rows]);
  const first = (cursor.getDay() + 6) % 7;
  const total = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((first + total) / 7) * 7 }, (_, i) => {
    const n = i - first + 1;
    return n >= 1 && n <= total ? new Date(cursor.getFullYear(), cursor.getMonth(), n) : null;
  });
  const title = cursor.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const move = (n: number) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + n, 1));
  const list = byDay.get(picked) ?? [];
  return (
    <section aria-label="Calendrier" className="mb-6 rounded-xl border bg-card p-3 sm:p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <Button size="icon" variant="outline" aria-label="Mois précédent" onClick={() => move(-1)}>
          <ChevronLeft />
        </Button>
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold capitalize">{title}</h2>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
              setPicked(keyOf(now));
            }}
          >
            Aujourd'hui
          </Button>
        </div>
        <Button size="icon" variant="outline" aria-label="Mois suivant" onClick={() => move(1)}>
          <ChevronRight />
        </Button>
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border text-xs">
        {DAYS.map((d) => (
          <div key={d} className="bg-muted px-1 py-1 text-center font-medium">
            {d}
          </div>
        ))}
        {cells.map((d, i) => {
          if (!d) return <div key={i} className="min-h-14 bg-muted/40 sm:min-h-20" />;
          const k = keyOf(d),
            items = byDay.get(k) ?? [];
          return (
            <button
              key={i}
              type="button"
              onClick={() => setPicked(k)}
              aria-label={`${d.toLocaleDateString("fr-FR", { dateStyle: "full" })}, ${items.length} rendez-vous`}
              className={`min-h-14 bg-background p-1 text-left align-top hover:bg-accent sm:min-h-20 ${picked === k ? "ring-2 ring-primary ring-inset" : ""}`}
            >
              <span
                className={`inline-block rounded-full px-1.5 ${k === keyOf(now) ? "bg-primary text-primary-foreground" : ""}`}
              >
                {d.getDate()}
              </span>
              <span className="hidden sm:block">
                {items.slice(0, 2).map((r) => (
                  <span
                    key={r.id}
                    className="mt-0.5 block truncate rounded bg-primary/10 px-1 text-[10px]"
                  >
                    {hour(r.starts_at)} {String(r.kind ?? "")}
                  </span>
                ))}
                {items.length > 2 && (
                  <span className="text-[10px] text-muted-foreground">+{items.length - 2}</span>
                )}
              </span>
              {items.length > 0 && (
                <span className="mt-1 block text-[10px] font-medium text-primary sm:hidden">
                  {items.length} RDV
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-3 text-sm" role="status">
        <p className="mb-1 font-medium capitalize">
          {new Date(`${picked}T12:00:00`).toLocaleDateString("fr-FR", { dateStyle: "full" })}
        </p>
        {list.length === 0 ? (
          <p className="text-muted-foreground">Aucun rendez-vous ce jour.</p>
        ) : (
          <ul className="space-y-1">
            {list.map((r) => (
              <li key={r.id} className="rounded-lg border p-2">
                <strong>{hour(r.starts_at)}</strong> · {String(r.kind ?? "")}
                {r.parties ? ` · ${String(r.parties)}` : ""}
                {r.place ? ` · ${String(r.place)}` : ""}
                {r.status ? ` · ${String(r.status)}` : ""}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
