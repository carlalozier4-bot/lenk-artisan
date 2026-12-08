import { createFileRoute } from "@tanstack/react-router";
import { FileDown } from "lucide-react";
import { PageHeader, Panel, DataTable, Status, Code, KpiGrid, Kpi, Gauge } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { FACTURES } from "@/data/mock";
import { eur, fdate } from "@/lib/fmt";
import { calculateSituationBilling } from "@/utils/btpCalculations";
import { FacturxReport } from "@/components/app/FacturxReport";
import { facturxDemoCompany, facturxDemoInvoices, facturxDemoClients } from "@/data/facturxDemo";

export const Route = createFileRoute("/factures")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Factures & Retenues de garantie — LENK OS" },
      { name: "description", content: "Factures BTP, contrôles automatisés des données et rapport des validations Factur-X restant à réaliser." },
      { property: "og:title", content: "Factures & Retenues — LENK OS" },
      { property: "og:description", content: "Factures BTP, contrôles automatisés des données et rapport des validations Factur-X restant à réaliser." },
    ],
  }),
  component: Factures,
});

type F = (typeof FACTURES)[number];
const calc = (f: F) => {
  const totals = calculateSituationBilling([{ name: f.n, quantity: 1, unitPrice: f.ht, progress: 100, previousProgress: 0, vatRate: f.tva * 100 }], 5);
  return { rg: totals.retentionTTC, net: totals.monthHT, tva: totals.totalVAT, ttc: totals.payableTTC };
};
const tone = { "Payée": "success", "En attente": "warning", "Relance 2 LRAR": "danger" } as const;

function Factures() {
  const totHT = FACTURES.reduce((a, f) => a + f.ht, 0);
  const enc = FACTURES.filter((f) => f.statut === "Payée").reduce((a, f) => a + calc(f).ttc, 0);
  const ouv = FACTURES.filter((f) => f.statut !== "Payée").reduce((a, f) => a + calc(f).ttc, 0);
  const rg = FACTURES.reduce((a, f) => a + calc(f).rg, 0);
  return (
    <>
      <PageHeader pole="Facturation & Trésorerie" title="Factures de séjour" description="Factures de séjour créées depuis les réservations. Facturation électronique via la plateforme agréée." />
      <KpiGrid>
        <Kpi label="Total facturé HT" value={eur(totHT)} />
        <Kpi label="Total encaissé TTC" value={eur(enc)} tone="success" />
        <Kpi label="Échéances ouvertes" value={eur(ouv)} hint="À recouvrer" tone="warning" />
        <Kpi label="Cumul retenues de garantie" value={eur(rg)} hint="5 % · libérable à 1 an" tone="info" />
      </KpiGrid>
      <Panel title="Registre de facturation">
        <DataTable<F>
          rows={FACTURES}
          cols={[
            { key: "n", label: "N° situation", render: (r) => <Code>{r.n}</Code> },
            { key: "d", label: "Date", render: (r) => fdate(r.date) },
            { key: "t", label: "Type", render: (r) => r.type },
            { key: "c", label: "Chantier", render: (r) => <Code>{r.code}</Code> },
            { key: "cl", label: "Client", render: (r) => r.client },
            { key: "m", label: "Marché", align: "right", render: (r) => eur(r.marche) },
            { key: "a", label: "Avancement", render: (r) => <Gauge value={r.av} /> },
            { key: "h", label: "Situation HT", align: "right", render: (r) => eur(r.ht) },
            { key: "rg", label: "RG 5 %", align: "right", render: (r) => <span className="text-muted-foreground">−{eur(calc(r).rg)}</span> },
            { key: "net", label: "Base TVA HT", align: "right", render: (r) => eur(calc(r).net) },
            { key: "tv", label: "TVA", align: "center", render: (r) => r.tva === 0 ? <Status tone="info">Autoliq.</Status> : `${r.tva * 100} %` },
            { key: "tt", label: "Total TTC", align: "right", render: (r) => <span className="font-semibold">{eur(calc(r).ttc)}</span> },
            { key: "s", label: "Statut", render: (r) => <Status tone={tone[r.statut as keyof typeof tone]}>{r.statut}</Status> },
            { key: "p", label: "", render: () => <Button size="sm" variant="outline" disabled title="Validation Factur-X non connectée"><FileDown /> Factur-X non disponible</Button> },
          ]}
        />
      </Panel>
      <div className="mt-4"><FacturxReport company={facturxDemoCompany} invoices={facturxDemoInvoices} clients={facturxDemoClients} demo /></div>
    </>
  );
}
