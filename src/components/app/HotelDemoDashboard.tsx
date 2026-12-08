import { Link } from "@tanstack/react-router";
import { BedDouble, CalendarCheck, Euro, Percent } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, Gauge, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import {
  occupancyKpis,
  planningGrid,
  quoteStay,
  touristTaxReturn,
  type BookingLite,
  type TaxSettings,
} from "@/lib/hotel-pricing";
import { eur } from "@/lib/fmt";

/**
 * Démonstration publique : « Domaine des Prés Verts — Gîtes & Lodges », données fictives reprises du classeur
 * « LENK OS ERP — Hôtellerie & Gîtes ». Tous les montants sont calculés par le vrai moteur de prix.
 */
const UNITS = [
  { id: "GIT-01", name: "Gîte Le Chêne", capacity: 4, base_rate: 140, cleaning_fee: 50 },
  { id: "GIT-02", name: "Gîte Les Oliviers", capacity: 6, base_rate: 160, cleaning_fee: 70 },
  { id: "LOD-01", name: "Lodge La Clairière", capacity: 2, base_rate: 195, cleaning_fee: 40 },
  { id: "SUI-01", name: "Suite Nuptiale", capacity: 2, base_rate: 250, cleaning_fee: 45 },
  { id: "VIL-01", name: "Grande Villa du Parc", capacity: 10, base_rate: 380, cleaning_fee: 120 },
  { id: "CHM-01", name: "Chambre Romantique", capacity: 2, base_rate: 110, cleaning_fee: 35 },
  { id: "CAB-01", name: "Cabane du Pêcheur", capacity: 2, base_rate: 110, cleaning_fee: 40 },
  { id: "STU-01", name: "Studio Cosy", capacity: 2, base_rate: 95, cleaning_fee: 30 },
];
const CHANNELS: Record<string, { commission_rate: number; collects_tourist_tax: boolean }> = {
  Airbnb: { commission_rate: 0.15, collects_tourist_tax: true },
  "Booking.com": { commission_rate: 0.15, collects_tourist_tax: false },
  Direct: { commission_rate: 0, collects_tourist_tax: false },
};
const TAX: TaxSettings = {
  tourist_tax_mode: "pourcentage",
  tourist_tax_rate: 0.05,
  tourist_tax_flat: 0,
  tourist_tax_cap: null,
  tourist_tax_additional_rate: 0,
};
const RAW: [string, string, string, string, number, number, string, string, string][] = [
  [
    "RES-20260815-001",
    "2026-08-15",
    "2026-08-18",
    "Dupont Jean",
    2,
    0,
    "GIT-01",
    "Airbnb",
    "Terminée",
  ],
  [
    "RES-20260816-002",
    "2026-08-16",
    "2026-08-21",
    "Famille Laurent",
    2,
    4,
    "VIL-01",
    "Booking.com",
    "Terminée",
  ],
  [
    "RES-20260818-003",
    "2026-08-18",
    "2026-08-20",
    "Martin Sophie",
    2,
    0,
    "LOD-01",
    "Direct",
    "Terminée",
  ],
  [
    "RES-20260820-004",
    "2026-08-20",
    "2026-08-24",
    "Moreau Thomas",
    5,
    0,
    "GIT-02",
    "Airbnb",
    "Confirmée",
  ],
  [
    "RES-20260822-005",
    "2026-08-22",
    "2026-08-25",
    "Dubois Claire",
    2,
    0,
    "SUI-01",
    "Direct",
    "Confirmée",
  ],
  [
    "RES-20260825-006",
    "2026-08-25",
    "2026-08-28",
    "Dupont Jean",
    2,
    0,
    "GIT-01",
    "Airbnb",
    "Confirmée",
  ],
  [
    "RES-20260806-007",
    "2026-08-06",
    "2026-08-13",
    "Famille Rossi",
    2,
    2,
    "GIT-02",
    "Booking.com",
    "Terminée",
  ],
  [
    "RES-20260808-008",
    "2026-08-08",
    "2026-08-15",
    "Van Dijk Pieter",
    2,
    1,
    "VIL-01",
    "Booking.com",
    "Terminée",
  ],
  [
    "RES-20260810-009",
    "2026-08-10",
    "2026-08-14",
    "Lefèvre Anna",
    2,
    0,
    "CAB-01",
    "Direct",
    "Terminée",
  ],
  [
    "RES-20260826-010",
    "2026-08-26",
    "2026-08-30",
    "Garcia Inès",
    2,
    0,
    "CHM-01",
    "Airbnb",
    "Option",
  ],
];
const BOOKINGS: (BookingLite & {
  channel: string;
  total: number;
  persons: number;
  tourist_tax_collected_by_channel: boolean;
})[] = RAW.map(([ref, arrival, departure, guest, adults, children, unitId, channel, status]) => {
  const unit = UNITS.find((u) => u.id === unitId)!;
  const ch = CHANNELS[channel]!;
  const q = quoteStay({
    unit,
    arrival,
    departure,
    adults,
    children,
    seasons: [],
    rates: [],
    channel: ch,
    tax: TAX,
  });
  return {
    id: ref,
    ref,
    unit_id: unitId,
    arrival,
    departure,
    status,
    guest_name: guest,
    channel,
    nights_amount: q.nights_amount,
    total_ttc: q.total_ttc,
    tourist_tax: q.tourist_tax,
    commission: q.commission,
    net_amount: q.net_amount,
    payment_status:
      status === "Terminée" ? "Payée" : status === "Option" ? "En attente" : "Acompte reçu",
    total: q.total_ttc,
    persons: adults + children,
    tourist_tax_collected_by_channel: q.tourist_tax_collected_by_channel,
  };
});
const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("fr-FR");

export function HotelDemoDashboard() {
  const k = occupancyKpis(BOOKINGS, UNITS.length, "2026-08-01", "2026-09-01");
  const grid = planningGrid(
    UNITS.map((u) => u.id),
    BOOKINGS,
    2026,
    8,
  );
  const q3 = touristTaxReturn(BOOKINGS, 2026)[2]!;
  const target = 15000;
  const byChannel = Object.keys(CHANNELS).map((name) => {
    const list = BOOKINGS.filter((b) => b.channel === name && b.status !== "Annulée");
    return {
      id: name,
      name,
      n: list.length,
      ca: list.reduce((s, b) => s + b.total, 0),
      com: list.reduce((s, b) => s + Number(b.commission), 0),
    };
  });
  return (
    <>
      <PageHeader
        pole="Domaine des Prés Verts · démonstration"
        title="Tableau de bord · août 2026"
        description="Données fictives reprises du classeur Hôtellerie & Gîtes. Prix, taxe de séjour et commissions sont calculés par le moteur réel de LENK OS."
        actions={
          <Button asChild>
            <Link to="/tarifs">Choisir mon offre</Link>
          </Button>
        }
      />
      <KpiGrid>
        <Kpi
          label="Taux d'occupation"
          value={`${Math.round(k.occupancy * 1000) / 10} %`}
          hint={`${k.sold_nights} nuitées vendues / ${k.available_nights} disponibles`}
          icon={BedDouble}
        />
        <Kpi label="Prix moyen par nuit (ADR)" value={eur(k.adr)} icon={Euro} />
        <Kpi
          label="RevPAR"
          value={eur(k.revpar)}
          hint="Revenu hébergement par nuit disponible"
          icon={Percent}
        />
        <Kpi
          label="Séjours / durée moyenne"
          value={`${k.bookings} · ${k.average_stay} n.`}
          icon={CalendarCheck}
        />
      </KpiGrid>
      <KpiGrid>
        <Kpi label="CA brut séjours (TTC)" value={eur(k.gross)} />
        <Kpi label="Commissions plateformes" value={eur(k.commissions)} tone="warning" />
        <Kpi
          label="Taxe de séjour collectée"
          value={eur(k.tourist_tax)}
          hint="À reverser, ne vous appartient pas"
        />
        <Kpi label="Revenu net hébergeur" value={eur(k.net)} tone="success" />
      </KpiGrid>

      <Panel
        title="Planning d'occupation · août 2026"
        subtitle="Vert : séjour confirmé · beige : option · rouge : surbooking (refusé par la base)"
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 min-w-40 bg-card p-2 text-left">Hébergement</th>
                {grid.days.map((d) => (
                  <th key={d} className="min-w-7 p-1 text-center font-normal">
                    {Number(d.slice(8))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {UNITS.map((u) => (
                <tr key={u.id} className="border-t">
                  <td className="sticky left-0 z-10 bg-card p-2">
                    <div className="font-medium">{u.name}</div>
                    <div className="text-muted-foreground">
                      {u.id} · {u.capacity} pers.
                    </div>
                  </td>
                  {(grid.rows[u.id] ?? []).map((c, i) => (
                    <td
                      key={grid.days[i]}
                      title={
                        c.booking ? `${c.booking.ref} · ${c.booking.guest_name}` : "Disponible"
                      }
                      className={`h-9 border-l p-0.5 text-center ${c.booking ? (c.booking.status === "Option" ? "bg-warning-soft" : "bg-success-soft") : ""}`}
                    >
                      {c.arrival ? (
                        <span className="block truncate font-medium">
                          {String(c.booking?.guest_name ?? "").split(" ")[0]}
                        </span>
                      ) : c.booking ? (
                        "•"
                      ) : (
                        ""
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Objectif du mois" subtitle={`${eur(k.gross)} sur ${eur(target)}`}>
          <div className="space-y-2 p-4">
            <Gauge
              value={Math.min(100, (k.gross / target) * 100)}
              tone={k.gross >= target ? "success" : "brand"}
            />
            <p className="text-xs text-muted-foreground">
              Reste à encaisser sur la période : {eur(k.unpaid)}
            </p>
          </div>
        </Panel>
        <Panel title="Par canal de réservation">
          <DataTable
            plain
            rows={byChannel}
            cols={[
              { key: "name", label: "Canal", render: (r) => r.name },
              { key: "n", label: "Séjours", align: "right", render: (r) => r.n },
              { key: "ca", label: "CA TTC", align: "right", render: (r) => eur(r.ca) },
              { key: "com", label: "Commissions", align: "right", render: (r) => eur(r.com) },
            ]}
          />
        </Panel>
        <Panel title="Réservations du mois">
          <DataTable
            plain
            rows={[...BOOKINGS].sort((a, b) => a.arrival.localeCompare(b.arrival))}
            cols={[
              {
                key: "ref",
                label: "N°",
                render: (r) => <span className="font-mono text-[11px]">{r.ref}</span>,
              },
              {
                key: "d",
                label: "Séjour",
                render: (r) => `${day(r.arrival)} → ${day(r.departure)}`,
              },
              { key: "g", label: "Voyageur", render: (r) => `${r.guest_name} (${r.persons})` },
              { key: "c", label: "Canal", render: (r) => r.channel },
              { key: "t", label: "Total TTC", align: "right", render: (r) => eur(r.total) },
              {
                key: "s",
                label: "Statut",
                render: (r) => (
                  <Status
                    tone={
                      r.status === "Terminée"
                        ? "success"
                        : r.status === "Option"
                          ? "warning"
                          : "info"
                    }
                  >
                    {r.status}
                  </Status>
                ),
              },
            ]}
          />
        </Panel>
        <Panel
          title="Taxe de séjour · 3e trimestre 2026"
          subtitle="5 % du prix par personne et par nuit, mineurs exonérés"
        >
          <div className="space-y-2 p-4 text-sm">
            <p className="flex justify-between">
              <span>Nuitées louées</span>
              <strong>{q3.nights}</strong>
            </p>
            <p className="flex justify-between">
              <span>Taxe perçue par vous (à reverser)</span>
              <strong>{eur(q3.collected_direct)}</strong>
            </p>
            <p className="flex justify-between">
              <span>Collectée directement par Airbnb</span>
              <strong>{eur(q3.collected_by_channel)}</strong>
            </p>
            <p className="flex justify-between text-muted-foreground">
              <span>Échéance indicative</span>
              <span>{day(q3.due_on)}</span>
            </p>
          </div>
        </Panel>
      </div>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Démonstration en lecture seule.{" "}
        <Link to="/tarifs" className="underline">
          Créer mon établissement
        </Link>
      </p>
    </>
  );
}
