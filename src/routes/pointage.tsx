import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader, Panel, DataTable, Code } from "@/components/app/ui";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SepaVirements } from "@/components/app/SepaVirements";
import { QrBorne } from "@/components/app/QrBorne";
import { eur, fdate } from "@/lib/fmt";

export const Route = createFileRoute("/pointage")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Pointage MO & Simulateur embauche — LENK OS" },
      { name: "description", content: "Heures compagnons, coût MO chargé et simulateur de coût d'embauche BTP." },
      { property: "og:title", content: "Pointage MO — LENK OS" },
      { property: "og:description", content: "Heures compagnons, coût MO chargé et simulateur de coût d'embauche BTP." },
    ],
  }),
  component: Pointage,
});

const H = [
  { date: "2026-04-20", ch: "CHT-2026-01", comp: "Julien R.", metier: "Plaquiste", hn: 7, hs: 1, taux: 38.5 },
  { date: "2026-04-20", ch: "CHT-2026-02", comp: "Mehdi A.", metier: "Plombier", hn: 7, hs: 0, taux: 44 },
  { date: "2026-04-21", ch: "CHT-2026-01", comp: "Karim B.", metier: "Maçon", hn: 7, hs: 2, taux: 42 },
  { date: "2026-04-21", ch: "CHT-2026-02", comp: "Mehdi A.", metier: "Plombier", hn: 7, hs: 1, taux: 44 },
];
type R = (typeof H)[number];
const cout = (r: R) => r.hn * r.taux + r.hs * r.taux * 1.25;

function Simulateur() {
  const [brut, setBrut] = useState(2400);
  const urssaf = brut * 0.32, cp = brut * 0.1975, total = brut + urssaf + cp;
  const horaire = total / 151.67;
  return (
    <Panel title="Simulateur de coût de revient embauche BTP">
      <div className="grid gap-4 p-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="brut">Salaire brut mensuel (€)</Label>
          <Input id="brut" type="number" value={brut} onChange={(e) => setBrut(Number(e.target.value) || 0)} />
          <p className="text-xs text-muted-foreground">Base 151,67 h / mois (35 h)</p>
        </div>
        <dl className="space-y-1.5 text-sm">
          {[["Salaire brut", brut], ["Cotisations URSSAF (32 %)", urssaf], ["Caisse congés payés CIBTP (19,75 %)", cp]].map(([l, v]) => (
            <div key={l as string} className="flex justify-between"><dt className="text-muted-foreground">{l}</dt><dd className="tabular">{eur(v as number)}</dd></div>
          ))}
          <div className="flex justify-between border-t pt-1.5 font-semibold"><dt>Coût employeur mensuel</dt><dd className="tabular">{eur(total)}</dd></div>
          <div className="flex justify-between font-semibold text-primary"><dt>Taux horaire chargé</dt><dd className="tabular">{eur(horaire)} /h</dd></div>
        </dl>
      </div>
    </Panel>
  );
}

export function Pointage() {
  return (
    <>
      <PageHeader pole="Opérations & Chantiers" title="Pointage · Compagnons & Extras" description="Heures compagnons, extras et sous-traitants imputées par chantier." />
      <Tabs defaultValue="comp">
        <TabsList className="mb-4">
          <TabsTrigger value="comp">Compagnons</TabsTrigger>
          <TabsTrigger value="qr">Borne QR Extras & ST</TabsTrigger>
        </TabsList>
        <TabsContent value="comp" className="space-y-4">
          <Panel title="Saisie des heures">
            <DataTable<R>
              rows={H}
              cols={[
                { key: "d", label: "Date", render: (r) => fdate(r.date) },
                { key: "c", label: "Chantier", render: (r) => <Code>{r.ch}</Code> },
                { key: "p", label: "Compagnon", render: (r) => <span className="font-medium">{r.comp}</span> },
                { key: "m", label: "Corps de métier", render: (r) => r.metier },
                { key: "hn", label: "H. normales", align: "right", render: (r) => r.hn },
                { key: "hs", label: "H. sup (+25 %)", align: "right", render: (r) => r.hs },
                { key: "t", label: "Taux chargé", align: "right", render: (r) => `${eur(r.taux)}/h` },
                { key: "co", label: "Coût total MO", align: "right", render: (r) => <span className="font-semibold">{eur(cout(r))}</span> },
              ]}
            />
          </Panel>
          <Simulateur />
        </TabsContent>
        <TabsContent value="qr" className="space-y-4"><QrBorne /><SepaVirements /></TabsContent>
      </Tabs>
    </>
  );
}
