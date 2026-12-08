import { useEffect, useRef, useState } from "react";
import { TrendingUp, TrendingDown } from "lucide-react";
import { PERIODS, revenueForPeriod, type InvoiceLike, type PeriodKey } from "@/lib/revenue-period";
import { cn } from "@/lib/utils";

const eur = (v: number) => v.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const eurShort = (v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} k€` : `${Math.round(v)} €`);
const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Compteur qui glisse de la valeur précédente à la nouvelle (easing), sans animation si l'utilisateur la désactive. */
function useCountUp(target: number, ms = 900) {
  const [val, setVal] = useState(target), from = useRef(target);
  useEffect(() => {
    if (reduced()) { setVal(target); from.current = target; return; }
    const start = performance.now(), a = from.current; let raf = 0;
    const tick = (t: number) => { const p = Math.min(1, (t - start) / ms), e = 1 - Math.pow(1 - p, 4); const cur = a + (target - a) * e; setVal(cur); from.current = cur; if (p < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return val;
}

export function RevenuePanel({ invoices, loading, failed }: { invoices: InvoiceLike[]; loading: boolean; failed: boolean }) {
  const [period, setPeriod] = useState<PeriodKey>("1m");
  const now = new Date(), nowYm = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit" }).format(now).slice(0, 7);
  const r = revenueForPeriod(invoices, period, nowYm), shown = useCountUp(r.total), max = Math.max(1, ...r.buckets.map((b) => b.value));
  const label = PERIODS.find((p) => p.key === period)!.label, up = (r.deltaPct ?? 0) >= 0;
  return (
    <section aria-label="Chiffre d’affaires HT" className="revenue-panel mb-6 overflow-hidden rounded-lg border bg-card p-4 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-medium text-muted-foreground">Chiffre d’affaires HT · {label}</div>
          <div className="mt-1 text-4xl font-semibold tracking-tight tabular" aria-live="polite" aria-atomic="true"><span className="sr-only">{eur(r.total)}</span><span aria-hidden>{failed ? "—" : loading ? "…" : eur(shown)}</span></div>
          <div key={period} className="revenue-fade mt-1 min-h-5 text-xs text-muted-foreground">
            {r.deltaPct !== null ? <span className={cn("inline-flex items-center gap-1 font-medium", up ? "text-success" : "text-destructive")}>{up ? <TrendingUp className="size-3.5" aria-hidden /> : <TrendingDown className="size-3.5" aria-hidden />}{up ? "+" : ""}{(r.deltaPct * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %</span> : null}
            {r.deltaPct !== null && <> par rapport à la période précédente ({eur(r.previous ?? 0)})</>}
            {r.previous === null && "Factures émises depuis votre arrivée, hors annulées"}
            {r.previous !== null && r.deltaPct === null && "Pas de période précédente comparable"}
          </div>
        </div>
        <div role="tablist" aria-label="Période du chiffre d’affaires" className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
          {PERIODS.map((p) => <button key={p.key} role="tab" aria-selected={period === p.key} onClick={() => setPeriod(p.key)} className={cn("rounded-md px-3 py-1.5 text-sm transition-all duration-300", period === p.key ? "bg-primary text-primary-foreground shadow scale-105" : "text-muted-foreground hover:bg-background")}>{p.label}</button>)}
        </div>
      </div>
      <div key={period} className="mt-5 flex h-36 items-end gap-1.5" role="img" aria-label={`Chiffre d’affaires mensuel, ${label}`}>
        {r.buckets.map((b, i) => (
          <div key={b.ym} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${b.label} : ${eur(b.value)}`}>
            {r.buckets.length <= 12 && <span className="revenue-fade mb-1 hidden text-[10px] text-muted-foreground sm:block" style={{ animationDelay: `${300 + i * 40}ms` }}>{b.value > 0 ? eurShort(b.value) : ""}</span>}
            <div className="revenue-bar w-full rounded-t bg-primary/80 group-hover:bg-primary" style={{ height: `${Math.max(b.value > 0 ? 3 : 1, (b.value / max) * 100)}%`, animationDelay: `${i * 45}ms`, opacity: b.value > 0 ? 1 : 0.25 }} />
            {r.buckets.length <= 12 && <span className="mt-1 truncate text-[10px] text-muted-foreground">{b.label}</span>}
          </div>
        ))}
      </div>
    </section>
  );
}
