import { createFileRoute } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { PageHeader, Panel, DataTable, Status, Code } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { JALONS, CLIENTS, ENTREPRISE } from "@/data/mock";
import { fdate, daysBetween } from "@/lib/fmt";

export const Route = createFileRoute("/planificateur")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Chantier & Planning — LENK OS" },
      { name: "description", content: "Phasage des jalons chantier et notifications client WhatsApp pré-remplies." },
      { property: "og:title", content: "Chantier & Planning — LENK OS" },
      { property: "og:description", content: "Phasage des jalons chantier et notifications client WhatsApp pré-remplies." },
    ],
  }),
  component: Planif,
});

type J = (typeof JALONS)[number];
const tone = { "Terminé": "success", "En cours": "info", "Planifié": "neutral" } as const;

const message = (j: J) => {
  const c = CLIENTS.find((x) => x.code === j.code)?.nom ?? "";
  if (j.statut === "Terminé") return `Bonjour ${c}, le jalon « ${j.des} » (${j.corps}) est terminé sur votre chantier ${j.code}. Merci de valider ce jalon pour déclencher la situation de travaux. — ${ENTREPRISE.nom}`;
  if (j.statut === "En cours") return `Bonjour ${c}, ${j.comp} est actuellement sur votre chantier ${j.code} pour : ${j.des}. Fin prévue le ${fdate(j.fin)}. — ${ENTREPRISE.nom}`;
  return `Bonjour ${c}, les fournitures « ${j.corps} » arriveront le ${fdate(j.debut)} pour démarrer : ${j.des}. Merci de prévoir l'accès au chantier. — ${ENTREPRISE.nom}`;
};

function Planif() {
  return (
    <>
      <PageHeader pole="Opérations & Chantiers" title="Planificateur & alertes WhatsApp" description="Phasage des jalons et messages terrain générés automatiquement pour vos clients." />
      <Panel title="Phasage des jalons" className="mb-6">
        <DataTable<J>
          rows={JALONS}
          cols={[
            { key: "n", label: "Jalon", render: (r) => `#${r.n}` },
            { key: "c", label: "Chantier", render: (r) => <Code>{r.code}</Code> },
            { key: "co", label: "Corps d'état", render: (r) => r.corps },
            { key: "d", label: "Description", render: (r) => r.des },
            { key: "p", label: "Compagnon", render: (r) => r.comp },
            { key: "db", label: "Début", render: (r) => fdate(r.debut) },
            { key: "f", label: "Fin", render: (r) => fdate(r.fin) },
            { key: "du", label: "Durée", align: "right", render: (r) => `${daysBetween(r.debut, r.fin) + 1} j` },
            { key: "s", label: "Statut", render: (r) => <Status tone={tone[r.statut as keyof typeof tone]}>{r.statut}</Status> },
          ]}
        />
      </Panel>
      <Panel title="Hub de notifications terrain WhatsApp" subtitle="Messages pré-remplis — un clic pour ouvrir WhatsApp">
        <div className="grid gap-3 p-4 lg:grid-cols-2">
          {JALONS.map((j) => {
            const m = message(j);
            return (
              <div key={j.n} className="flex flex-col gap-3 rounded-lg border p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">Jalon #{j.n} · {j.code}</span>
                  <Status tone={tone[j.statut as keyof typeof tone]}>{j.statut}</Status>
                </div>
                <p className="rounded-md bg-success-soft p-3 text-[13px] leading-relaxed">{m}</p>
                <Button asChild variant="whatsapp" size="sm" className="self-start">
                  <a href={`https://wa.me/${ENTREPRISE.tel}?text=${encodeURIComponent(m)}`} target="_blank" rel="noreferrer">
                    <MessageCircle /> Envoyer sur WhatsApp
                  </a>
                </Button>
              </div>
            );
          })}
        </div>
      </Panel>
    </>
  );
}
