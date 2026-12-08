import { Check, FileText, Loader2, Sparkles } from "lucide-react";

export type AiStep = { label: string; detail?: string };

/** Panneau d'avancement animé d'une lecture / analyse IA : document scanné, étapes cochées, barre de progression. */
export function AiProgress({ title, steps, active, percent, live }: { title: string; steps: AiStep[]; active: number; percent?: number; live?: string | undefined }) {
  const pct = percent ?? Math.min(95, Math.round(((active + 0.5) / steps.length) * 100));
  return (
    <div role="status" aria-live="polite" className="mb-4 overflow-hidden rounded-lg border border-primary/30 bg-primary/5 p-4">
      <div className="flex items-start gap-4">
        <div className="relative hidden h-20 w-16 shrink-0 overflow-hidden rounded-md border bg-card sm:block" aria-hidden="true">
          <FileText className="absolute inset-0 m-auto h-8 w-8 text-muted-foreground/60" />
          <span className="lenk-scan-line absolute inset-x-0 top-[6%] h-0.5 bg-primary shadow-[0_0_8px_hsl(var(--primary))]" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-primary" />{title}</p>
          <ol className="mt-2 space-y-1">
            {steps.map((s, i) => (
              <li key={s.label} className={`flex items-center gap-2 text-sm ${i > active ? "text-muted-foreground/60" : i === active ? "font-medium" : "text-muted-foreground"}`}>
                {i < active ? <Check className="h-4 w-4 text-success" /> : i === active ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : <span className="h-4 w-4 rounded-full border border-current opacity-40" />}
                <span className="min-w-0 [overflow-wrap:anywhere]">{s.label}{i === active && s.detail ? ` · ${s.detail}` : ""}</span>
              </li>
            ))}
          </ol>
          {live && <p className="mt-2 text-xs text-muted-foreground">{live}</p>}
          <div className="relative mt-3 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${pct}%` }} />
            <span className="lenk-shimmer absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-transparent via-white/40 to-transparent" />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Ne fermez pas la page.</p>
        </div>
      </div>
    </div>
  );
}
