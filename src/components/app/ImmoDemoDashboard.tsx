import { Link } from "@tanstack/react-router";
import { Briefcase, Euro, Target, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import { PIPELINE_STAGES } from "@/lib/immo";
import { eur } from "@/lib/fmt";

/** Démonstration publique de l'agence : données fictives reprises du classeur « LENK OS — métier d'immobilier ». */
const STAGES = [
  { n: 2, fai: 361600, w: 4740 },
  { n: 2, fai: 481675, w: 10133.75 },
  { n: 3, fai: 921625, w: 32287.5 },
  { n: 2, fai: 1034400, w: 38460 },
  { n: 1, fai: 399000, w: 19000 },
];
const MANDATES = [
  {
    id: "1",
    ref: "MND-2026-004",
    bien: "Propriété de caractère · Olivet",
    type: "Mandat Exclusif",
    net: 750000,
    fee: 30000,
    status: "4. Compromis signé",
  },
  {
    id: "2",
    ref: "MND-2026-006",
    bien: "Immeuble de rapport · Orléans Bourgogne",
    type: "Mandat Semi-Exclusif",
    net: 450000,
    fee: 22500,
    status: "2. Mandat Actif / En Vente",
  },
  {
    id: "3",
    ref: "MND-2026-005",
    bien: "Maison individuelle · Saint-Jean-le-Blanc",
    type: "Mandat Simple",
    net: 290000,
    fee: 15950,
    status: "2. Mandat Actif / En Vente",
  },
  {
    id: "4",
    ref: "MND-2026-009",
    bien: "Local commercial · Orléans Halles",
    type: "Mandat Exclusif",
    net: 220000,
    fee: 13200,
    status: "2. Mandat Actif / En Vente",
  },
  {
    id: "5",
    ref: "MND-2026-007",
    bien: "Appartement T3 · Fleury-les-Aubrais",
    type: "Mandat Exclusif",
    net: 165000,
    fee: 10725,
    status: "2. Mandat Actif / En Vente",
  },
];
const VISITS = [
  { id: "1", d: "Lun. 14:30", k: "Signature compromis de vente", p: "B. Girard & M. Dupont" },
  { id: "2", d: "Mar. 11:00", k: "Négociation & offre d'achat", p: "C. Renard & Mme Lefebvre" },
  { id: "3", d: "Mer. 16:00", k: "Contre-visite avec expert", p: "J. & É. Leroy" },
  { id: "4", d: "Jeu. 09:30", k: "Prise de mandat & estimation", p: "M. et Mme Gautier" },
];

export function ImmoDemoDashboard() {
  return (
    <>
      <PageHeader
        pole="LENK Immobilier & Prestige · démonstration"
        title="Tableau de bord de l'agence"
        description="Données fictives. Pilotage commercial : honoraires, portefeuille de mandats, pipeline en 5 étapes et commissions."
        actions={
          <Button asChild>
            <Link to="/tarifs">Voir les offres</Link>
          </Button>
        }
      />
      <KpiGrid>
        <Kpi
          label="CA honoraires HT"
          value={eur(112497)}
          icon={Euro}
          tone="success"
          hint="Objectif 450 000 € · 25 %"
        />
        <Kpi
          label="Stock portefeuille FAI"
          value={eur(3227172)}
          icon={Briefcase}
          hint="12 mandats, dont 7 exclusifs"
        />
        <Kpi
          label="CA pondéré du pipeline"
          value={eur(104621.25)}
          icon={Target}
          tone="info"
          hint="Taux de conversion 10 %"
        />
        <Kpi
          label="Commissions négociateurs HT"
          value={eur(74582.1)}
          icon={Users}
          hint={`Part nette agence ${eur(37914.9)}`}
        />
      </KpiGrid>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Cadencement du pipeline en 5 étapes">
          <DataTable
            plain
            rows={STAGES.map((s, i) => ({ ...s, id: String(i), name: PIPELINE_STAGES[i] }))}
            cols={[
              { key: "e", label: "Étape", render: (r) => r.name },
              { key: "n", label: "Affaires", align: "right", render: (r) => String(r.n) },
              { key: "f", label: "Volume FAI", align: "right", render: (r) => eur(r.fai) },
              {
                key: "w",
                label: "CA pondéré",
                align: "right",
                render: (r) => <strong>{eur(r.w)}</strong>,
              },
            ]}
          />
        </Panel>
        <Panel title="Prochains rendez-vous">
          <DataTable
            plain
            rows={VISITS}
            cols={[
              { key: "d", label: "Quand", render: (r) => r.d },
              { key: "k", label: "Rendez-vous", render: (r) => r.k },
              { key: "p", label: "Parties", render: (r) => r.p },
              { key: "s", label: "Statut", render: () => <Status tone="info">Confirmé</Status> },
            ]}
          />
        </Panel>
      </div>
      <Panel title="Affaires phares du portefeuille" className="mt-6">
        <DataTable
          rows={MANDATES}
          cols={[
            {
              key: "r",
              label: "Mandat",
              render: (r) => <span className="font-medium">{r.ref}</span>,
            },
            { key: "b", label: "Bien & ville", render: (r) => r.bien },
            { key: "t", label: "Type", render: (r) => r.type },
            { key: "n", label: "Net vendeur", align: "right", render: (r) => eur(r.net) },
            { key: "h", label: "Honoraires TTC", align: "right", render: (r) => eur(r.fee) },
            {
              key: "f",
              label: "Prix FAI",
              align: "right",
              render: (r) => <strong>{eur(r.net + r.fee)}</strong>,
            },
            { key: "s", label: "Statut", render: (r) => <Status tone="info">{r.status}</Status> },
          ]}
        />
      </Panel>
    </>
  );
}
