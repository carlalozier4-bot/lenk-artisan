import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Ban, Upload, Wallet } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Panel, DataTable, Status, Code, Gauge, KpiGrid, Kpi } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { eur, fdate, daysBetween } from "@/lib/fmt";

export const Route = createFileRoute("/sous-traitance")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Sous-traitance & Extras — LENK OS" },
      { name: "description", content: "Bouclier anti-solidarité URSSAF : validité des attestations et blocage automatique des paiements." },
      { property: "og:title", content: "Sous-traitance & Extras — LENK OS" },
      { property: "og:description", content: "Bouclier anti-solidarité URSSAF : validité des attestations et blocage automatique des paiements." },
    ],
  }),
  component: ST,
});

const TODAY = new Date().toISOString().slice(0, 10);
const addDays = (d: string, n: number) => new Date(new Date(d).getTime() + n * 86400000).toISOString().slice(0, 10);
const addMonths = (d: string, n: number) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x.toISOString().slice(0, 10); };
const subMonths = (d: string, n: number) => addMonths(d, -n);

type R = { n: string; st: string; lot: string; ch: string; ht: number; av: number; attest: string; dec: string };
const INIT: R[] = [
  { n: "ST-2026-01", st: "Élec Loire SARL", lot: "Électricité", ch: "CHT-2026-01", ht: 14800, av: 0.45, attest: subMonths(addDays(TODAY, 120), 6), dec: "Valide 12/2026" },
  { n: "ST-2026-02", st: "Plomberie Ducrot", lot: "Plomberie", ch: "CHT-2026-02", ht: 6200, av: 0.6, attest: subMonths(addDays(TODAY, 18), 6), dec: "Valide 06/2027" },
  { n: "ST-2026-03", st: "SAS Levage BTP Centre", lot: "Levage / Grutage", ch: "CHT-2026-03", ht: 9800, av: 0.3, attest: subMonths(addDays(TODAY, -45), 6), dec: "Valide 03/2027" },
  { n: "ST-2026-04", st: "Couverture Val de Loire", lot: "Couverture", ch: "CHT-2026-03", ht: 22500, av: 0.05, attest: subMonths(addDays(TODAY, 70), 6), dec: "Valide 09/2027" },
];
const expiry = (r: R) => addMonths(r.attest, 6);
const remaining = (r: R) => daysBetween(TODAY, expiry(r));

function ST() {
  const [rows, setRows] = useState(INIT);
  const renew = (n: string) => {
    setRows((rs) => rs.map((r) => (r.n === n ? { ...r, attest: TODAY } : r)));
    toast.success("Nouvelle attestation URSSAF enregistrée — paiement débloqué");
  };
  const blocked = rows.filter((r) => remaining(r) < 0).length;
  return (
    <>
      <PageHeader pole="Opérations & Chantiers" title="Contrats de sous-traitance" description="Bouclier anti-solidarité financière (Art. L. 8222-1 C. trav.) · Autoliquidation TVA Art. 283-2 CGI" />
      <KpiGrid>
        <Kpi label="Marchés ST engagés HT" value={eur(rows.reduce((a, r) => a + r.ht, 0))} />
        <Kpi label="Retenues de garantie 5 %" value={eur(rows.reduce((a, r) => a + r.ht * 0.05, 0))} tone="info" />
        <Kpi label="Attestations valides" value={`${rows.length - blocked} / ${rows.length}`} tone={blocked ? "warning" : "success"} />
        <Kpi label="Paiements bloqués" value={String(blocked)} tone={blocked ? "danger" : "success"} />
      </KpiGrid>
      <Panel title="Contrôle de vigilance URSSAF" subtitle="Attestation de vigilance valable 6 mois — vérification obligatoire dès 5 000 € HT">
        <DataTable<R>
          rows={rows}
          cols={[
            { key: "n", label: "Contrat", render: (r) => <Code>{r.n}</Code> },
            { key: "s", label: "Sous-traitant", render: (r) => <span className="font-medium">{r.st}</span> },
            { key: "l", label: "Lot", render: (r) => r.lot },
            { key: "c", label: "Chantier", render: (r) => <Code>{r.ch}</Code> },
            { key: "h", label: "Montant HT", align: "right", render: (r) => eur(r.ht) },
            { key: "a", label: "Avancement", render: (r) => <Gauge value={r.av} tone="info" /> },
            { key: "d", label: "Attestation du", render: (r) => fdate(r.attest) },
            { key: "j", label: "Validité restante", align: "right", render: (r) => {
              const j = remaining(r);
              return <span className={j < 0 ? "font-semibold text-destructive" : j < 30 ? "text-warning" : ""}>{j < 0 ? `expirée depuis ${-j} j` : `${j} j`}</span>;
            }},
            { key: "u", label: "Vigilance", render: (r) => {
              const j = remaining(r);
              return j < 0 ? <Status tone="danger">🚨 EXPIRÉE (&gt;6 MOIS)</Status> : j < 30 ? <Status tone="warning">À renouveler</Status> : <Status tone="success">Valide</Status>;
            }},
            { key: "de", label: "Décennale", render: (r) => <Status tone="success">{r.dec}</Status> },
            { key: "p", label: "Règlement", render: (r) => remaining(r) < 0 ? (
              <div className="flex gap-1.5">
                <Button size="sm" variant="destructive" disabled><Ban /> ⛔ PAIEMENT BLOQUÉ (Risque solidarité financière)</Button>
                <Button size="sm" variant="outline" asChild>
                  <label className="cursor-pointer"><Upload /> Attestation<input type="file" accept=".pdf,image/*" className="hidden" onChange={(e) => e.target.files?.length && renew(r.n)} /></label>
                </Button>
              </div>
            ) : (
              <Button size="sm" onClick={() => toast.success(`Règlement de ${r.st} préparé`)}><Wallet /> Régler la situation</Button>
            )},
          ]}
        />
      </Panel>
    </>
  );
}
