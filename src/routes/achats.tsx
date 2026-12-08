import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Panel, DataTable, Status, Code, KpiGrid, Kpi } from "@/components/app/ui";
import { eur, fdate } from "@/lib/fmt";

export const Route = createFileRoute("/achats")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Achats & Stocks matériaux — LENK OS" },
      { name: "description", content: "Bons de livraison, imputation chantier, ruptures de stock et RFA fournisseurs." },
      { property: "og:title", content: "Achats & Stocks — LENK OS" },
      { property: "og:description", content: "Bons de livraison, imputation chantier, ruptures de stock et RFA fournisseurs." },
    ],
  }),
  component: Achats,
});

const BL = [
  { bl: "BL-PP-88412", date: "2026-04-14", f: "Point.P Orléans", art: "Plaques BA13 ×40, rails 48", ch: "CHT-2026-01", ht: 612.4 },
  { bl: "BL-CH-20931", date: "2026-04-16", f: "Chausson Matériaux", art: "Béton C25/30 6 m³", ch: "CHT-2026-03", ht: 780 },
  { bl: "BL-PP-88577", date: "2026-04-19", f: "Point.P Orléans", art: "Grès cérame 60×60 — 50 m²", ch: "CHT-2026-02", ht: 1680 },
];
const STOCK = [
  { art: "Vis placo 25 mm (boîte 1000)", qte: 2, seuil: 5 },
  { art: "Mortier colle C2 (sac 25 kg)", qte: 14, seuil: 10 },
  { art: "Gaine ICTA Ø20 (couronne)", qte: 1, seuil: 4 },
  { art: "Enduit de lissage (sac 20 kg)", qte: 8, seuil: 6 },
];
const RFA = [
  { f: "Point.P", ca: 18450, palier: 20000, taux: 0.03 },
  { f: "Chausson Matériaux", ca: 9200, palier: 15000, taux: 0.025 },
];

function Achats() {
  return (
    <>
      <PageHeader pole="Opérations & Chantiers" title="Achats & stocks matériaux" />
      <KpiGrid>
        <Kpi label="Achats du mois HT" value={eur(3072.4)} />
        <Kpi label="Articles en rupture" value="2" tone="danger" />
        <Kpi label="RFA estimées" value={eur(553.5 + 230)} tone="success" />
        <Kpi label="Fournisseurs actifs" value="2" />
      </KpiGrid>
      <Panel title="Suivi des bons de livraison" className="mb-4">
        <DataTable<(typeof BL)[number]>
          rows={BL}
          cols={[
            { key: "b", label: "N° BL", render: (r) => <Code>{r.bl}</Code> },
            { key: "d", label: "Date", render: (r) => fdate(r.date) },
            { key: "f", label: "Fournisseur", render: (r) => r.f },
            { key: "a", label: "Articles", render: (r) => r.art },
            { key: "c", label: "Imputation", render: (r) => <Code>{r.ch}</Code> },
            { key: "h", label: "Montant HT", align: "right", render: (r) => eur(r.ht) },
          ]}
        />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Stock dépôt">
          <DataTable<(typeof STOCK)[number]>
            rows={STOCK}
            cols={[
              { key: "a", label: "Article", render: (r) => r.art },
              { key: "q", label: "Qté", align: "right", render: (r) => r.qte },
              { key: "s", label: "Seuil", align: "right", render: (r) => r.seuil },
              { key: "st", label: "Alerte", render: (r) => r.qte < r.seuil ? <Status tone="danger">Rupture imminente</Status> : <Status tone="success">OK</Status> },
            ]}
          />
        </Panel>
        <Panel title="Remises de fin d'année (RFA)">
          <DataTable<(typeof RFA)[number]>
            rows={RFA}
            cols={[
              { key: "f", label: "Fournisseur", render: (r) => r.f },
              { key: "c", label: "CA cumulé", align: "right", render: (r) => eur(r.ca) },
              { key: "p", label: "Palier", align: "right", render: (r) => eur(r.palier) },
              { key: "r", label: "Reste", align: "right", render: (r) => eur(r.palier - r.ca) },
              { key: "e", label: "RFA si palier", align: "right", render: (r) => <span className="text-success">{eur(r.palier * r.taux)}</span> },
            ]}
          />
        </Panel>
      </div>
    </>
  );
}
