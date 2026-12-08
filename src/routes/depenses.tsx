import { createFileRoute } from "@tanstack/react-router";
import { useState, type DragEvent } from "react";
import { UploadCloud } from "lucide-react";
import { PageHeader, Panel, DataTable, Status, Code, KpiGrid, Kpi } from "@/components/app/ui";
import { eur, fdate } from "@/lib/fmt";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/depenses")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Dépenses OCR / IA — LENK OS" },
      { name: "description", content: "Lecture automatique des tickets et factures fournisseurs, TVA récupérable et imputation chantier." },
      { property: "og:title", content: "Dépenses OCR / IA — LENK OS" },
      { property: "og:description", content: "Lecture automatique des tickets et factures fournisseurs, TVA récupérable et imputation chantier." },
    ],
  }),
  component: Dep,
});

type D = { d: string; f: string; cat: string; ht: number; tva: number; ch: string; ok: boolean };
const INIT: D[] = [
  { d: "2026-04-14", f: "Ticket Leroy Merlin Saran", cat: "Quincaillerie", ht: 84.5, tva: 0.2, ch: "CHT-2026-01", ok: true },
  { d: "2026-04-15", f: "TotalEnergies — Gazole", cat: "Carburant", ht: 96.2, tva: 0.2, ch: "CHT-2026-02", ok: true },
  { d: "2026-04-16", f: "Facture Point.P n°F-55231", cat: "Matériaux", ht: 1250, tva: 0.2, ch: "CHT-2026-03", ok: true },
];

function Dep() {
  const [rows, setRows] = useState(INIT);
  const [over, setOver] = useState(false);
  const add = (name: string) =>
    void name;
  const onDrop = (e: DragEvent) => {
    e.preventDefault(); setOver(false);
    Array.from(e.dataTransfer.files).forEach((f) => add(f.name));
  };
  const ht = rows.reduce((a, r) => a + r.ht, 0);
  const tva = rows.reduce((a, r) => a + r.ht * r.tva, 0);
  return (
    <>
      <PageHeader pole="Facturation & Trésorerie" title="Dépenses — flux OCR / IA" />
      <KpiGrid>
        <Kpi label="Dépenses traitées" value={String(rows.length)} />
        <Kpi label="Total HT" value={eur(ht)} />
        <Kpi label="TVA déductible récupérable" value={eur(tva)} tone="success" />
        <Kpi label="Taux d'imputation auto" value={`${Math.round((rows.filter((r) => r.ok).length / rows.length) * 100)} %`} tone="info" />
      </KpiGrid>
      <label
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn("mb-6 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed bg-card p-10 text-center transition-colors", over && "border-primary bg-accent")}
      >
        <UploadCloud className="h-8 w-8 text-primary" />
        <div className="text-sm font-medium">Glisser-déposer un ticket ou une facture fournisseur</div>
        <div className="text-xs text-muted-foreground">PDF, JPG, PNG — ou cliquez pour parcourir</div>
        <input type="file" accept=".pdf,image/*" multiple className="hidden" onChange={(e) => Array.from(e.target.files ?? []).forEach((f) => add(f.name))} />
      </label>
      <Panel title="Dépenses traitées par IA">
        <DataTable<D>
          rows={rows}
          cols={[
            { key: "d", label: "Date", render: (r) => fdate(r.d) },
            { key: "f", label: "Justificatif", render: (r) => <span className="font-medium">{r.f}</span> },
            { key: "c", label: "Catégorie", render: (r) => r.cat },
            { key: "h", label: "Montant HT", align: "right", render: (r) => eur(r.ht) },
            { key: "t", label: "TVA récupérable", align: "right", render: (r) => eur(r.ht * r.tva) },
            { key: "tt", label: "TTC", align: "right", render: (r) => <span className="font-semibold">{eur(r.ht * (1 + r.tva))}</span> },
            { key: "i", label: "Imputation", render: (r) => <Code>{r.ch}</Code> },
            { key: "s", label: "", render: (r) => r.ok ? <Status tone="success">✅ Validé IA</Status> : <Status tone="warning">En analyse</Status> },
          ]}
        />
      </Panel>
    </>
  );
}
