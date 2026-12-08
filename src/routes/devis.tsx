import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Panel, DataTable, Status, Code, KpiGrid, Kpi } from "@/components/app/ui";
import { AVENANTS } from "@/data/mock";
import { eur, fdate } from "@/lib/fmt";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DGD, computeDGD } from "@/lib/dgd";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/devis")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Devis & Avenants — LENK OS" },
      { name: "description", content: "Registre des avenants : travaux modificatifs, impact délai et signature." },
      { property: "og:title", content: "Devis & Avenants — LENK OS" },
      { property: "og:description", content: "Registre des avenants : travaux modificatifs, impact délai et signature." },
    ],
  }),
  component: Devis,
});

type A = (typeof AVENANTS)[number];

function Devis() {
  const total = AVENANTS.reduce((a, b) => a + b.ht, 0);
  return (
    <>
      <PageHeader pole="Commercial & Études" title="Devis, situations & avenants" description="Travaux modificatifs signés ou en attente sur les marchés en cours." />
      <Tabs defaultValue="av">
      <TabsList className="mb-4"><TabsTrigger value="av">Avenants</TabsTrigger><TabsTrigger value="dgd">Clôture & DGD</TabsTrigger></TabsList>
      <TabsContent value="dgd"><Dgd /></TabsContent>
      <TabsContent value="av">
      <KpiGrid>
        <Kpi label="Devis de base CHT-2026-02" value={eur(38500)} />
        <Kpi label="Impact avenants HT" value={eur(total)} tone={total >= 0 ? "success" : "danger"} />
        <Kpi label="Marché actualisé HT" value={eur(38500 + total)} />
        <Kpi label="Impact délai cumulé" value={`${AVENANTS.reduce((a, b) => a + b.delai, 0)} j`} tone="warning" />
      </KpiGrid>
      <Panel title="Registre des avenants">
        <DataTable<A>
          rows={AVENANTS}
          cols={[
            { key: "n", label: "N°", render: (r) => <Code>{r.n}</Code> },
            { key: "d", label: "Date", render: (r) => fdate(r.date) },
            { key: "de", label: "Désignation DTU", render: (r) => r.des },
            { key: "c", label: "Corps d'état", render: (r) => r.corps },
            { key: "h", label: "Montant HT", align: "right", render: (r) => <span className={r.ht < 0 ? "text-destructive" : ""}>{eur(r.ht)}</span> },
            { key: "i", label: "Délai", align: "right", render: (r) => `${r.delai > 0 ? "+" : ""}${r.delai} j` },
            { key: "s", label: "Signature", render: (r) => <Status tone={r.statut === "Signé" ? "success" : "warning"}>{r.statut}</Status> },
          ]}
        />
      </Panel>
      </TabsContent>
      </Tabs>
    </>
  );
}

function Dgd() {
  const r = computeDGD(DGD);
  const lines: [string, number, boolean?][] = [
    ["1. Marché initial HT", DGD.marche],
    ["2. Avenants signés AV-01 à AV-05", DGD.avenants],
    ["3. Total définitif du marché HT", r.total, true],
    ["4. Acompte 30 % à la commande", -r.acompte],
    ["5. Situations de travaux réglées", -DGD.situations],
    ["6. Retenue de garantie 5 % consignée", -r.rg],
  ];
  return (
    <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
      <Panel title="Décompte général définitif — CHT-2026-01" subtitle="Tableau de réconciliation officielle (norme NF P 03-001)">
        <div className="divide-y text-sm">
          {lines.map(([l, v, b]) => (
            <div key={l} className={cn("flex justify-between px-4 py-2.5", b && "bg-muted/60 font-semibold")}>
              <span>{l}</span><span className={cn("tabular", v < 0 && "text-destructive")}>{v > 0 && !b && l.startsWith("2") ? "+" : ""}{eur(v)}</span>
            </div>
          ))}
        </div>
      </Panel>
      <div className="space-y-4">
        <div className="rounded-lg bg-gradient-to-br from-success to-info p-5 text-primary-foreground shadow-lg">
          <div className="text-xs font-semibold uppercase tracking-wide">Solde net DGD exigible immédiat</div>
          <div className="mt-1 text-3xl font-bold tabular">{eur(r.soldeHT)} HT</div>
          <div className="text-lg font-semibold tabular opacity-90">{eur(r.soldeTTC)} TTC</div>
        </div>
        <div className="rounded-lg border bg-card p-4 shadow-card">
          <div className="text-xs font-semibold uppercase tracking-wide text-info">Déblocage retenue de garantie N+1</div>
          <div className="mt-1 text-2xl font-semibold tabular">{eur(r.rgTTC)} TTC</div>
          <div className="text-sm text-muted-foreground">Échéance le {fdate(DGD.echeanceRG)} — sauf réserves notifiées (Loi 71-584)</div>
        </div>
      </div>
    </div>
  );
}
