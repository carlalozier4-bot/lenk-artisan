import { useState, type ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, type LucideIcon } from "lucide-react";

export function PageHeader({ pole, title, description, actions }: { pole: string; title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">{pole}</div>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}

const toneCls = {
  default: "text-foreground",
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
  info: "text-info",
} as const;
export type Tone = keyof typeof toneCls;

export function Kpi({ label, value, hint, icon: Icon, tone = "default" }: { label: string; value: string; hint?: string; icon?: LucideIcon; tone?: Tone }) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-card">
      <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
        {label}
        {Icon && <Icon className="h-4 w-4" />}
      </div>
      <div className={cn("mt-2 text-2xl font-semibold tracking-tight tabular", toneCls[tone])}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

export function KpiGrid({ children }: { children: ReactNode }) {
  return <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{children}</div>;
}

export function Panel({ title, subtitle, actions, children, className }: { title?: string; subtitle?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-lg border bg-card shadow-card", className)}>
      {title && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">{title}</h2>
            {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      <div>{children}</div>
    </section>
  );
}

const statusVariants = cva("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium", {
  variants: {
    tone: {
      success: "bg-success-soft text-success",
      warning: "bg-warning-soft text-warning",
      danger: "bg-danger-soft text-destructive",
      info: "bg-info-soft text-info",
      neutral: "bg-muted text-muted-foreground",
      brand: "bg-accent text-accent-foreground",
    },
  },
  defaultVariants: { tone: "neutral" },
});
export function Status({ tone, children }: VariantProps<typeof statusVariants> & { children: ReactNode }) {
  return (
    <span className={statusVariants({ tone })}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

export type Col<T> = { key: string; label: string; align?: "right" | "center"; render: (r: T) => ReactNode };
/** Au-delà de 5 lignes, le tableau se replie (« Déplier ») ; au-delà de 50, un défilement interne et une pagination le gardent dans son cadre. */
export const TABLE_COLLAPSED_ROWS = 5;
export const TABLE_SCROLL_ROWS = 50;
export const TABLE_PAGE_SIZE = 50;

export function DataTable<T>({ cols, rows, foot, onRowClick, plain }: { cols: Col<T>[]; rows: T[]; foot?: ReactNode; onRowClick?: (r: T) => void; plain?: boolean }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const total = rows.length;
  const foldable = !plain && total > TABLE_COLLAPSED_ROWS;
  const scrolling = foldable && open && total > TABLE_SCROLL_ROWS;
  const pages = scrolling ? Math.ceil(total / TABLE_PAGE_SIZE) : 1;
  const current = Math.min(page, pages - 1);
  const visible = !foldable ? rows : !open ? rows.slice(0, TABLE_COLLAPSED_ROWS) : scrolling ? rows.slice(current * TABLE_PAGE_SIZE, (current + 1) * TABLE_PAGE_SIZE) : rows;
  const from = scrolling ? current * TABLE_PAGE_SIZE : 0;
  return (
    <div>
      <div className={cn("overflow-x-auto", scrolling && "max-h-[28rem] overflow-y-auto")} {...(scrolling ? { tabIndex: 0, role: "region", "aria-label": "Tableau défilant" } : {})}>
        <table className="w-full min-w-max text-[13px]">
          <thead className={cn(scrolling && "sticky top-0 z-10 bg-muted")}>
            <tr className="border-b bg-muted/60 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
              {cols.map((c) => (
                <th key={c.key} className={cn("whitespace-nowrap px-3 py-2 font-medium", c.align === "right" && "text-right", c.align === "center" && "text-center")}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((r, i) => (
              <tr key={from + i} className={cn("border-b last:border-0 hover:bg-muted/40", onRowClick && "cursor-pointer")} {...(onRowClick ? { onClick: () => onRowClick(r) } : {})}>
                {cols.map((c) => (
                  <td key={c.key} className={cn("whitespace-nowrap px-3 py-2 tabular", c.align === "right" && "text-right", c.align === "center" && "text-center")}>
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {foot && <tfoot className="border-t bg-muted/40 font-semibold">{foot}</tfoot>}
        </table>
      </div>
      {foldable && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/30 px-3 py-2 text-xs">
          <button type="button" className="inline-flex items-center gap-1 font-medium text-primary hover:underline" aria-expanded={open} onClick={() => { setOpen(!open); setPage(0); }}>
            {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            {open ? "Replier" : `Déplier (${total - TABLE_COLLAPSED_ROWS} autre${total - TABLE_COLLAPSED_ROWS > 1 ? "s" : ""} ligne${total - TABLE_COLLAPSED_ROWS > 1 ? "s" : ""})`}
          </button>
          {!open && <span className="text-muted-foreground">{TABLE_COLLAPSED_ROWS} lignes affichées sur {total}</span>}
          {scrolling && (
            <span className="flex items-center gap-2" aria-label="Pagination du tableau">
              <button type="button" className="rounded border px-2 py-1 disabled:opacity-40" disabled={current === 0} onClick={() => setPage(current - 1)} aria-label="Page précédente"><ChevronLeft className="h-3.5 w-3.5" /></button>
              <span className="tabular text-muted-foreground">Page {current + 1} sur {pages} · lignes {from + 1}–{Math.min(total, from + TABLE_PAGE_SIZE)} sur {total}</span>
              <button type="button" className="rounded border px-2 py-1 disabled:opacity-40" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} aria-label="Page suivante"><ChevronRight className="h-3.5 w-3.5" /></button>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function Gauge({ value, tone = "brand" }: { value: number; tone?: "brand" | "success" | "danger" | "info" }) {
  const c = { brand: "bg-primary", success: "bg-success", danger: "bg-destructive", info: "bg-info" }[tone];
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", c)} style={{ width: `${Math.min(100, value * 100)}%` }} />
      </div>
      <span className="text-xs text-muted-foreground">{Math.round(value * 100)}%</span>
    </div>
  );
}

export function Code({ children }: { children: ReactNode }) {
  return <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">{children}</span>;
}

export function ComingSoon({ pole, title, description, blocks }: { pole: string; title: string; description: string; blocks: string[] }) {
  return (
    <>
      <PageHeader pole={pole} title={title} description={description} />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {blocks.map((b) => (
          <div key={b} className="flex h-36 flex-col justify-between rounded-lg border border-dashed bg-card p-4">
            <div className="text-sm font-medium">{b}</div>
            <div className="space-y-1.5">
              <div className="h-2 w-3/4 rounded bg-muted" />
              <div className="h-2 w-1/2 rounded bg-muted" />
            </div>
            <Status tone="neutral">Module en préparation</Status>
          </div>
        ))}
      </div>
    </>
  );
}
