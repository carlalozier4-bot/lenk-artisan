import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Panel, DataTable, Code, KpiGrid, Kpi } from "@/components/app/ui";
import { eur, num } from "@/lib/fmt";

export const Route = createFileRoute("/logistique")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Logistique & Bilan carbone — LENK OS" },
      { name: "description", content: "Coûts de trajets chantier, temps de route MO et émissions kg CO2e." },
      { property: "og:title", content: "Logistique & Carbone — LENK OS" },
      { property: "og:description", content: "Coûts de trajets chantier, temps de route MO et émissions kg CO2e." },
    ],
  }),
  component: Logi,
});

const FLOTTE = { "Kangoo": { km: 0.32, co2: 0.14 }, "Master": { km: 0.48, co2: 0.22 }, "Benne 3,5 t": { km: 0.62, co2: 0.28 } } as const;
const T = [
  { ch: "CHT-2026-01", dest: "Orléans centre", v: "Master" as const, km: 12, min: 25, ar: 22 },
  { ch: "CHT-2026-02", dest: "Olivet", v: "Kangoo" as const, km: 9, min: 18, ar: 16 },
  { ch: "CHT-2026-03", dest: "Saint-Jean-de-Braye", v: "Benne 3,5 t" as const, km: 15, min: 28, ar: 10 },
];
type R = (typeof T)[number];
const TAUX = 40;
const c = (r: R) => {
  const km = r.km * 2 * r.ar;
  return { km, veh: km * FLOTTE[r.v].km, mo: (r.min * 2 * r.ar / 60) * TAUX, co2: km * FLOTTE[r.v].co2 };
};

function Logi() {
  const tot = T.map(c).reduce((a, b) => ({ km: a.km + b.km, veh: a.veh + b.veh, mo: a.mo + b.mo, co2: a.co2 + b.co2 }), { km: 0, veh: 0, mo: 0, co2: 0 });
  return (
    <>
      <PageHeader pole="Opérations & Chantiers" title="Logistique & bilan carbone" description={`Aller-retour dépôt ↔ chantier · Taux MO route ${TAUX} €/h`} />
      <KpiGrid>
        <Kpi label="Kilomètres cumulés" value={`${num(tot.km)} km`} />
        <Kpi label="Coût véhicules" value={eur(tot.veh)} />
        <Kpi label="Temps de route MO" value={eur(tot.mo)} tone="warning" />
        <Kpi label="Bilan carbone" value={`${num(tot.co2)} kg CO2e`} tone="success" />
      </KpiGrid>
      <Panel title="Calculateur de trajets chantiers">
        <DataTable<R>
          rows={T}
          cols={[
            { key: "c", label: "Chantier", render: (r) => <Code>{r.ch}</Code> },
            { key: "d", label: "Destination", render: (r) => r.dest },
            { key: "v", label: "Véhicule", render: (r) => r.v },
            { key: "k", label: "Distance", align: "right", render: (r) => `${r.km} km` },
            { key: "a", label: "A/R", align: "right", render: (r) => r.ar },
            { key: "kt", label: "Km total", align: "right", render: (r) => num(c(r).km) },
            { key: "ve", label: "Coût véhicule", align: "right", render: (r) => eur(c(r).veh) },
            { key: "mo", label: "Temps route MO", align: "right", render: (r) => eur(c(r).mo) },
            { key: "co", label: "kg CO2e", align: "right", render: (r) => num(c(r).co2, 1) },
          ]}
        />
      </Panel>
    </>
  );
}
