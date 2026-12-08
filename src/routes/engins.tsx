import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Panel, DataTable, Status } from "@/components/app/ui";
import { eur } from "@/lib/fmt";

export const Route = createFileRoute("/engins")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Location d'engins — LENK OS" },
      { name: "description", content: "Parc propre vs location Kiloutou / Loxam, seuil d'arbitrage et CACES requis." },
      { property: "og:title", content: "Location d'engins — LENK OS" },
      { property: "og:description", content: "Parc propre vs location Kiloutou / Loxam, seuil d'arbitrage et CACES requis." },
    ],
  }),
  component: Engins,
});

const E = [
  { e: "Mini-pelle 1,5 t", src: "Kiloutou", jour: 165, achat: 28000, jours: 42, caces: "R482 cat. A" },
  { e: "Nacelle ciseaux 8 m", src: "Loxam", jour: 120, achat: 19500, jours: 18, caces: "R486 cat. B" },
  { e: "Bétonnière 350 L", src: "Parc propre", jour: 0, achat: 1200, jours: 60, caces: "—" },
  { e: "Chariot télescopique", src: "Loxam", jour: 210, achat: 65000, jours: 9, caces: "R482 cat. F" },
];
type R = (typeof E)[number];

function Engins() {
  return (
    <>
      <PageHeader pole="Opérations & Chantiers" title="Location d'engins" description="Seuil d'arbitrage sur 12 mois = prix d'achat ÷ tarif journalier de location : nombre de jours de location par an à partir duquel l'achat est remboursé en un an." />
      <Panel title="Parc & arbitrage location / achat">
        <DataTable<R>
          rows={E}
          cols={[
            { key: "e", label: "Engin", render: (r) => <span className="font-medium">{r.e}</span> },
            { key: "s", label: "Origine", render: (r) => <Status tone={r.src === "Parc propre" ? "success" : "info"}>{r.src}</Status> },
            { key: "j", label: "Tarif / jour", align: "right", render: (r) => r.jour ? eur(r.jour) : "—" },
            { key: "a", label: "Prix achat", align: "right", render: (r) => eur(r.achat) },
            { key: "u", label: "Jours / an", align: "right", render: (r) => r.jours },
            { key: "se", label: "Seuil (j / an)", align: "right", render: (r) => r.jour ? Math.round(r.achat / r.jour) : "—" },
            { key: "v", label: "Verdict", render: (r) => {
              if (!r.jour) return <Status tone="success">Possédé</Status>;
              return r.jours > r.achat / r.jour ? <Status tone="warning">Achat rentable</Status> : <Status tone="neutral">Garder la location</Status>;
            }},
            { key: "c", label: "CACES requis", render: (r) => r.caces },
          ]}
        />
      </Panel>
    </>
  );
}
