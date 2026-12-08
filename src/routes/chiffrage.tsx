import { createFileRoute } from "@tanstack/react-router";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { PageHeader, Panel, DataTable } from "@/components/app/ui";
import { CHIFFRAGE } from "@/data/mock";
import { eur, pct, num } from "@/lib/fmt";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/chiffrage")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Chiffrage chantier — LENK OS" },
      { name: "description", content: "Chiffrage granulaire par lot DTU avec sécurité anti-perte de marge." },
      { property: "og:title", content: "Chiffrage chantier — LENK OS" },
      { property: "og:description", content: "Chiffrage granulaire par lot DTU avec sécurité anti-perte de marge." },
    ],
  }),
  component: Chiffrage,
});

type L = (typeof CHIFFRAGE)[number];
const ds = (l: L) => l.mat + l.h * l.taux;

export function AntiPerte({ debourse, pv }: { debourse: number; pv: number }) {
  const m = pv - debourse;
  const ok = m / pv >= 0.25;
  return (
    <div className={cn("mb-6 grid gap-4 rounded-lg border p-4 sm:grid-cols-4", ok ? "border-success/40 bg-success-soft" : "border-destructive/40 bg-danger-soft")}>
      <div className="flex items-center gap-3">
        {ok ? <ShieldCheck className="h-8 w-8 text-success" /> : <ShieldAlert className="h-8 w-8 text-destructive" />}
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide">Sécurité anti-perte</div>
          <div className={cn("text-sm font-medium", ok ? "text-success" : "text-destructive")}>{ok ? "Marge ≥ 25 % — devis sécurisé" : "Marge < 25 % — risque de perte"}</div>
        </div>
      </div>
      <div><div className="text-xs text-muted-foreground">Déboursé sec total</div><div className="text-xl font-semibold tabular">{eur(debourse)}</div></div>
      <div><div className="text-xs text-muted-foreground">Prix de vente devis HT</div><div className="text-xl font-semibold tabular">{eur(pv)}</div></div>
      <div><div className="text-xs text-muted-foreground">Marge brute</div><div className={cn("text-xl font-semibold tabular", ok ? "text-success" : "text-destructive")}>{eur(m)} · {pct(m / pv, 1)}</div></div>
    </div>
  );
}

function Chiffrage() {
  const deb = CHIFFRAGE.reduce((a, l) => a + ds(l), 0);
  const pv = CHIFFRAGE.reduce((a, l) => a + l.pv, 0);
  return (
    <>
      <PageHeader pole="Commercial & Études" title="Chiffrage chantier" description="CHT-2026-02 · Rénovation appartement Sophie Martin — Olivet" />
      <AntiPerte debourse={deb} pv={pv} />
      <Panel title="Tableau de chiffrage granulaire" subtitle="Déboursé sec = Matériaux + Temps MO × Taux chargé">
        <DataTable<L>
          rows={CHIFFRAGE}
          cols={[
            { key: "l", label: "Lot / Poste", render: (r) => <span className="font-medium">{r.lot}</span> },
            { key: "d", label: "Désignation (DTU)", render: (r) => r.des },
            { key: "u", label: "Unité", align: "center", render: (r) => r.u },
            { key: "q", label: "Qté", align: "right", render: (r) => num(r.q) },
            { key: "m", label: "Matériaux HT", align: "right", render: (r) => eur(r.mat) },
            { key: "h", label: "Temps MO", align: "right", render: (r) => `${r.h} h` },
            { key: "t", label: "Taux chargé", align: "right", render: (r) => `${num(r.taux, 2)} €/h` },
            { key: "ds", label: "Déboursé sec", align: "right", render: (r) => eur(ds(r)) },
            { key: "pv", label: "Prix vente HT", align: "right", render: (r) => <span className="font-medium">{eur(r.pv)}</span> },
            { key: "mg", label: "Marge ligne", align: "right", render: (r) => {
              const m = (r.pv - ds(r)) / r.pv;
              return <span className={m >= 0.25 ? "text-success" : "text-destructive"}>{pct(m, 1)}</span>;
            }},
          ]}
        />
      </Panel>
    </>
  );
}
