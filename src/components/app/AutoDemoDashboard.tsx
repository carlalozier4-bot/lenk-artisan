import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { DataTable, Panel, Status } from "./ui";
import { AutoDashboardView } from "./AutoViews";
import { DEFAULT_AUTO_SETTINGS, daysInStock, type AutoRow } from "@/lib/auto";
import { eur } from "@/lib/fmt";

/**
 * Démonstration publique : « Auto Négoce Prestige », données fictives reprises du classeur
 * « LENK OS ERP — Négoce Automobile & VO ». Coût de revient et marges calculés comme la base de données.
 */
type Demo = [
  ref: string,
  entry: string,
  plate: string,
  make: string,
  model: string,
  version: string,
  energy: string,
  purchase: number,
  workshop: number,
  status: string,
  saleDate: string | null,
  sale: number | null,
  supplier: string,
];
const DATA: Demo[] = [
  [
    "VO-2026-001",
    "2026-09-02",
    "FJ-842-EK",
    "Renault",
    "Clio V",
    "1.0 TCe 100 Intens",
    "Essence",
    9800,
    450,
    "Vendu / Livré",
    "2026-10-05",
    12400,
    "Martin Thomas (CNI)",
  ],
  [
    "VO-2026-002",
    "2026-09-15",
    "GK-119-TZ",
    "Peugeot",
    "208 II",
    "1.2 PureTech 100 Allure",
    "Essence",
    11200,
    380,
    "Vendu / Livré",
    "2026-10-22",
    13900,
    "SARL Garage du Centre (SIRET)",
  ],
  [
    "VO-2026-003",
    "2026-10-01",
    "EN-603-PM",
    "Volkswagen",
    "Golf 7",
    "1.6 TDI 115 Confortline",
    "Diesel",
    10500,
    620,
    "Vendu / Livré",
    "2026-11-04",
    13200,
    "Dubois Claire (CNI)",
  ],
  [
    "VO-2026-004",
    "2026-10-10",
    "FN-284-XB",
    "Citroën",
    "C3 III",
    "1.2 PureTech 83 Shine",
    "Essence",
    8100,
    320,
    "Réservé (Acompte)",
    null,
    10500,
    "BCA Enchères Auto (facture)",
  ],
  [
    "VO-2026-005",
    "2026-10-18",
    "FM-931-QC",
    "Toyota",
    "Yaris IV",
    "116h Dynamic Business",
    "Hybride",
    13400,
    0,
    "En stock - Dispo",
    null,
    null,
    "Rousseau Eric (CNI)",
  ],
  [
    "VO-2026-006",
    "2026-10-25",
    "GG-471-LH",
    "Renault",
    "Captur II",
    "1.3 TCe 130 Intens EDC",
    "Essence",
    12900,
    0,
    "En stock - Dispo",
    null,
    null,
    "Leroux David (CNI)",
  ],
  [
    "VO-2026-007",
    "2026-11-02",
    "GL-582-WR",
    "Peugeot",
    "3008 II",
    "1.5 BlueHDi 130 Allure EAT8",
    "Diesel",
    16800,
    640,
    "En préparation atelier",
    null,
    null,
    "Alcopa Auction (bordereau)",
  ],
  [
    "VO-2026-008",
    "2026-11-08",
    "GH-320-KP",
    "Audi",
    "A3 Sportback",
    "35 TDI 150 S-Line S tronic",
    "Diesel",
    17500,
    0,
    "En stock - Dispo",
    null,
    null,
    "Girard Patrick (CNI)",
  ],
];
const VEHICLES: AutoRow[] = DATA.map(
  (
    [
      ref,
      entry,
      plate,
      make,
      model,
      version,
      energy,
      purchase,
      workshop,
      status,
      saleDate,
      sale,
      supplier,
    ],
    i,
  ) => ({
    id: String(i + 1),
    ref,
    entry_kind: "Achat VO",
    entry_date: entry,
    plate,
    vin: "VF1RJA00568912345",
    make,
    model,
    version,
    energy,
    purchase_price: purchase,
    workshop_costs: workshop,
    cost_price: purchase + workshop,
    status,
    sale_date: saleDate,
    sale_price: sale,
    asking_price: sale ?? Math.round(((purchase + workshop) * 1.2) / 100) * 100,
    gross_margin: sale === null ? null : sale - purchase,
    net_margin: sale === null ? null : sale - purchase - workshop,
    supplier_identity: supplier,
  }),
);
const SALES: AutoRow[] = [
  { id: "s1", ref: "FAC-2026-001", op_type: "Vente VO", status: "Payée", siv_fee: 90 },
  { id: "s2", ref: "FAC-2026-002", op_type: "Vente VO", status: "Payée", siv_fee: 90 },
  { id: "s3", ref: "FAC-2026-003", op_type: "Vente VO", status: "Payée", siv_fee: 90 },
  {
    id: "s4",
    ref: "FAC-2026-004",
    op_type: "Acompte réservation",
    status: "Acompte reçu",
    siv_fee: 90,
  },
];
const SIV: AutoRow[] = [
  {
    id: "d7",
    vehicle_id: "7",
    kind: "Déclaration d'achat (DA)",
    status: "En cours",
    due_on: "2026-11-17",
  },
];

export function AutoDemoDashboard() {
  const today = new Date("2026-11-24T12:00:00Z");
  return (
    <>
      <AutoDashboardView
        vehicles={VEHICLES}
        sales={SALES}
        siv={SIV}
        s={DEFAULT_AUTO_SETTINGS}
        micro
        demo
      />
      <Panel title="Livre de police & stock VO (extrait)" className="mt-4">
        <DataTable<AutoRow>
          rows={VEHICLES}
          cols={[
            {
              key: "ref",
              label: "N° police",
              render: (v) => <span className="font-mono text-xs">{String(v.ref)}</span>,
            },
            {
              key: "car",
              label: "Véhicule",
              render: (v) => `${String(v.make)} ${String(v.model)} · ${String(v.plate)}`,
            },
            {
              key: "buy",
              label: "Achat",
              align: "right",
              render: (v) => eur(Number(v.purchase_price)),
            },
            {
              key: "work",
              label: "Atelier",
              align: "right",
              render: (v) => eur(Number(v.workshop_costs)),
            },
            {
              key: "cost",
              label: "Coût de revient",
              align: "right",
              render: (v) => <strong>{eur(Number(v.cost_price))}</strong>,
            },
            {
              key: "net",
              label: "Marge nette",
              align: "right",
              render: (v) => (v.net_margin === null ? "—" : eur(Number(v.net_margin))),
            },
            {
              key: "days",
              label: "Jours",
              align: "right",
              render: (v) => `${daysInStock(v.entry_date, v.sale_date, today)} j`,
            },
            {
              key: "status",
              label: "Statut",
              render: (v) => (
                <Status
                  tone={
                    v.status === "Vendu / Livré"
                      ? "success"
                      : v.status === "En stock - Dispo"
                        ? "info"
                        : "warning"
                  }
                >
                  {String(v.status)}
                </Status>
              ),
            },
          ]}
        />
      </Panel>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button asChild>
          <Link to="/auth">Créer mon compte</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/tarifs">Voir les offres</Link>
        </Button>
      </div>
    </>
  );
}
