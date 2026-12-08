import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Panel, DataTable, Status } from "@/components/app/ui";
import { fdate, daysBetween } from "@/lib/fmt";

export const Route = createFileRoute("/securite")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Sécurité, Habilitations & DUERP — LENK OS" },
      { name: "description", content: "Registre du personnel : CACES, habilitations électriques, visites médicales et VGP." },
      { property: "og:title", content: "Sécurité & DUERP — LENK OS" },
      { property: "og:description", content: "Registre du personnel : CACES, habilitations électriques, visites médicales et VGP." },
    ],
  }),
  component: Secu,
});

const REF = "2026-04-24";
const R = [
  { p: "Karim B.", type: "CACES", ref: "R482 cat. A — Mini-pelle", exp: "2027-02-10" },
  { p: "Karim B.", type: "Visite médicale", ref: "Suivi individuel renforcé", exp: "2026-05-12" },
  { p: "Julien R.", type: "CACES", ref: "R408 — Échafaudage", exp: "2026-03-30" },
  { p: "Mehdi A.", type: "Habilitation élec.", ref: "B1V / BR", exp: "2028-01-15" },
  { p: "Mehdi A.", type: "VGP EPI", ref: "Harnais antichute", exp: "2026-04-02" },
  { p: "Julien R.", type: "Visite médicale", ref: "SIR", exp: "2026-11-20" },
];
type Row = (typeof R)[number];

function Secu() {
  return (
    <>
      <PageHeader pole="Conformité & Légal" title="Sécurité, habilitations & DUERP" description={`Registre unique du personnel · Calcul au ${fdate(REF)}`} />
      <Panel title="Registre des habilitations & contrôles">
        <DataTable<Row>
          rows={R}
          cols={[
            { key: "p", label: "Salarié", render: (r) => <span className="font-medium">{r.p}</span> },
            { key: "t", label: "Type", render: (r) => r.type },
            { key: "r", label: "Référence", render: (r) => r.ref },
            { key: "e", label: "Échéance", render: (r) => fdate(r.exp) },
            { key: "j", label: "Jours restants", align: "right", render: (r) => {
              const j = daysBetween(REF, r.exp);
              return <span className={j < 0 ? "font-semibold text-destructive" : j < 30 ? "text-warning" : ""}>{j}</span>;
            }},
            { key: "s", label: "Statut", render: (r) => {
              const j = daysBetween(REF, r.exp);
              return j < 0 ? <Status tone="danger">❌ CONTRÔLE DÉPASSÉ</Status> : j < 30 ? <Status tone="warning">À renouveler</Status> : <Status tone="success">Valide</Status>;
            }},
          ]}
        />
      </Panel>
    </>
  );
}
