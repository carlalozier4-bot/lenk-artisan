import { createFileRoute } from "@tanstack/react-router";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CalendarClock, PiggyBank, ShieldCheck, TrendingDown } from "lucide-react";
import { PageHeader, Panel, KpiGrid, Kpi } from "@/components/app/ui";
import { eur, eur0 } from "@/lib/fmt";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/tresorerie")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Trésorerie & Prévisionnel 90 jours — LENK OS" },
      { name: "description", content: "Boule de cristal BTP : courbe de trésorerie à 90 jours et matrice de flux prévisionnels." },
      { property: "og:title", content: "Trésorerie & 90 j — LENK OS" },
      { property: "og:description", content: "Boule de cristal BTP : courbe de trésorerie à 90 jours et matrice de flux prévisionnels." },
    ],
  }),
  component: Treso,
});

const SEUIL = 10000;
const START = 49091.19;
const CHARGES = [
  { l: "Salaires compagnons", v: 4800 },
  { l: "Loyer dépôt", v: 1250 },
  { l: "SMABTP décennale + RC", v: 850 },
  { l: "Leasing fourgons", v: 1100 },
  { l: "Expert-comptable & logiciels", v: 900 },
  { l: "Carburant & télécom", v: 600 },
];
const FIXES = CHARGES.reduce((a, b) => a + b.v, 0); // 9 500
const MOIS = [
  { k: "+30 j", enc: 38288.81, varia: 10000 },
  { k: "+60 j", enc: 24548, varia: 12500 },
  { k: "+90 j", enc: 8500, varia: 11000 },
];
let s = START;
const DATA = [{ k: "Aujourd'hui", solde: START }, ...MOIS.map((m) => {
  s += m.enc - FIXES - m.varia;
  return { k: m.k.replace("+", "J+").replace(" j", ""), solde: Math.round(s) };
})];
const low = Math.min(...DATA.slice(1).map((d) => d.solde));

function Treso() {
  return (
    <>
      <PageHeader pole="Facturation & Trésorerie" title="La boule de cristal BTP à 90 jours" description="Projection de trésorerie à partir des situations attendues, charges fixes et sorties variables." />
      <KpiGrid>
        <Kpi label="Solde bancaire aujourd'hui" value={eur(START)} icon={PiggyBank} />
        <Kpi label="Point bas à 90 j" value={eur0(low)} icon={TrendingDown} tone={low < SEUIL * 2 ? "warning" : "success"} />
        <Kpi label="Horizon critique" value={DATA.find((d) => d.solde === low)?.k ?? "—"} icon={CalendarClock} />
        <Kpi label="Risque découvert" value={low < SEUIL ? "⚠ Seuil franchi" : "Aucun risque"} hint={`Marge sur seuil ${eur0(low - SEUIL)}`} icon={ShieldCheck} tone={low < SEUIL ? "danger" : "success"} />
      </KpiGrid>
      <Panel title="Courbe de trésorerie projetée" className="mb-4">
        <div className="h-80 p-4">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={DATA} margin={{ top: 10, right: 20, left: 10, bottom: 0 }}>
              <defs>
                <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--success)" stopOpacity={0.45} />
                  <stop offset="100%" stopColor="var(--success)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="k" stroke="var(--muted-foreground)" fontSize={12} />
              <YAxis stroke="var(--muted-foreground)" fontSize={12} tickFormatter={(v) => `${Math.round(v / 1000)} k€`} domain={[0, "dataMax + 10000"]} />
              <Tooltip formatter={(v: number) => eur0(v)} contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
              <ReferenceLine y={SEUIL} stroke="var(--destructive)" strokeWidth={2} strokeDasharray="6 4" label={{ value: "Seuil de sécurité incompressible 10 000 €", fill: "var(--destructive)", fontSize: 11, position: "insideBottomRight" }} />
              <Area type="monotone" dataKey="solde" stroke="var(--success)" strokeWidth={2.5} fill="url(#g)" dot={{ r: 4, fill: "var(--success)" }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Panel>
      <Panel title="Matrice des flux prévisionnels">
        <div className="grid divide-y md:grid-cols-3 md:divide-x md:divide-y-0">
          {MOIS.map((m) => {
            const net = m.enc - FIXES - m.varia;
            return (
              <div key={m.k} className="space-y-3 p-4 text-sm">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{m.k}</div>
                <Row l="(+) Encaissements situations" v={m.enc} tone="success" />
                <div>
                  <Row l="(−) Charges fixes récurrentes" v={-FIXES} tone="danger" />
                  <ul className="mt-1 space-y-0.5 pl-3 text-[11px] text-muted-foreground">
                    {CHARGES.map((c) => <li key={c.l} className="flex justify-between"><span>{c.l}</span><span className="tabular">{eur0(c.v)}</span></li>)}
                  </ul>
                </div>
                <Row l="(−) Sorties variables matériaux / ST" v={-m.varia} tone="danger" />
                <div className={cn("flex justify-between rounded-md px-3 py-2 font-semibold", net >= 0 ? "bg-success-soft text-success" : "bg-danger-soft text-destructive")}>
                  <span>Flux net du mois</span><span className="tabular">{net >= 0 ? "+" : ""}{eur0(net)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </Panel>
    </>
  );
}

function Row({ l, v, tone }: { l: string; v: number; tone: "success" | "danger" }) {
  return (
    <div className="flex justify-between">
      <span>{l}</span>
      <span className={cn("font-medium tabular", tone === "success" ? "text-success" : "text-destructive")}>{v > 0 ? "+" : ""}{eur0(v)}</span>
    </div>
  );
}
