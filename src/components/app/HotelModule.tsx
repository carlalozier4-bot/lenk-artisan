import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Mail, Pencil, Plus, Receipt, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, Kpi, KpiGrid, PageHeader, Panel, Status, type Col } from "./ui";
import {
  createStayInvoice,
  deleteHotel,
  getHotelSettings,
  listHotel,
  saveHotel,
  syncCalendarsNow,
} from "@/lib/hotel.functions";
import {
  HOTEL_FIELDS,
  fillTemplate,
  hcell,
  hotelProfile,
  supplyStatus,
  type HotelField,
  type HotelRow,
  type HotelTable,
} from "@/lib/hotel";
import { findOverbookings, loyaltyOf } from "@/lib/hotel-pricing";
import { eur } from "@/lib/fmt";
import type { Company } from "@/types/btp";

const num = (v: unknown) => Number(v ?? 0) || 0;
const txt = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
export const day = (v: unknown) =>
  v ? new Date(`${String(v).slice(0, 10)}T00:00:00`).toLocaleDateString("fr-FR") : "—";
const pct = (v: unknown) =>
  `${(num(v) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;

type Refs = Partial<Record<HotelTable, HotelRow[]>>;
type Ctx = { rows: HotelRow[]; refs: Refs };
type Tone = "success" | "warning" | "danger" | "info";
type ModuleDef = {
  table: HotelTable;
  pole: string;
  title: string;
  description: string;
  addLabel: string;
  needs?: HotelTable[];
  cols: (ctx: Ctx) => Col<HotelRow>[];
  kpis?: (ctx: Ctx) => { label: string; value: string; tone?: Tone }[];
  notice?: ReactNode | ((company: Company) => ReactNode);
};

const refLabel = (ctx: Ctx, table: HotelTable, id: unknown, key = "name") =>
  txt(
    hcell(
      ctx.refs[table]?.find((r) => r.id === id),
      key,
    ),
  );
const statusTone = (s: unknown): Tone =>
  ["Terminée", "Payée", "Conforme", "OK", "Restituée"].includes(String(s))
    ? "success"
    : [
          "Annulée",
          "No-show",
          "Rupture",
          "À reprendre",
          "Dégâts constatés",
          "Retenue partielle",
        ].includes(String(s))
      ? "danger"
      : ["Option", "En attente", "À faire", "À commander", "Acompte reçu"].includes(String(s))
        ? "warning"
        : "info";
const badge = (s: unknown) => <Status tone={statusTone(s)}>{txt(s)}</Status>;
const today = () => new Date().toISOString().slice(0, 10);

export const HOTEL_MODULES: Record<string, ModuleDef> = {
  "/reservations": {
    table: "hotel_bookings",
    pole: "Réservations & Séjours",
    title: "Réservations & séjours",
    addLabel: "Nouvelle réservation",
    description:
      "Chaque réservation calcule seule le prix nuit par nuit selon vos saisons, le ménage, les extras, la taxe de séjour et la commission du canal. Deux séjours ne peuvent jamais se chevaucher sur le même hébergement.",
    needs: ["hotel_units", "hotel_guests", "hotel_channels"],
    kpis: ({ rows }) => {
      const active = rows.filter((r) => !["Annulée", "No-show"].includes(String(r.status)));
      const t = today();
      return [
        { label: "Séjours actifs", value: String(active.length) },
        { label: "CA brut (TTC)", value: eur(active.reduce((s, r) => s + num(r.total_ttc), 0)) },
        {
          label: "Revenu net hébergeur",
          value: eur(active.reduce((s, r) => s + num(r.net_amount), 0)),
          tone: "success",
        },
        {
          label: "Reste à encaisser",
          value: eur(
            active
              .filter((r) => r.payment_status !== "Payée")
              .reduce((s, r) => s + num(r.total_ttc) - num(r.deposit_paid), 0),
          ),
          tone: "warning",
        },
        {
          label: "Arrivées à venir",
          value: String(
            active.filter((r) => String(r.arrival) >= t && r.status !== "En cours").length,
          ),
          tone: "info",
        },
      ];
    },
    cols: (ctx) => [
      {
        key: "ref",
        label: "N° réservation",
        render: (r) => <span className="font-mono text-xs">{txt(r.ref)}</span>,
      },
      {
        key: "dates",
        label: "Séjour",
        render: (r) => `${day(r.arrival)} → ${day(r.departure)} · ${num(r.nights)} n.`,
      },
      {
        key: "guest",
        label: "Voyageur",
        render: (r) =>
          `${txt(r.guest_name)} (${num(r.adults)}${num(r.children) ? ` + ${num(r.children)} enf.` : ""})`,
      },
      { key: "unit", label: "Hébergement", render: (r) => refLabel(ctx, "hotel_units", r.unit_id) },
      {
        key: "channel",
        label: "Canal",
        render: (r) => refLabel(ctx, "hotel_channels", r.channel_id),
      },
      {
        key: "nights_amount",
        label: "Nuitées",
        align: "right",
        render: (r) => eur(num(r.nights_amount)),
      },
      {
        key: "tax",
        label: "Taxe séjour",
        align: "right",
        render: (r) =>
          `${eur(num(r.tourist_tax))}${r.tourist_tax_collected_by_channel ? " (OTA)" : ""}`,
      },
      {
        key: "commission",
        label: "Commission",
        align: "right",
        render: (r) => eur(num(r.commission)),
      },
      {
        key: "total",
        label: "Total TTC",
        align: "right",
        render: (r) => <strong>{eur(num(r.total_ttc))}</strong>,
      },
      {
        key: "status",
        label: "Statut",
        render: (r) => (
          <div className="flex flex-wrap gap-1">
            {badge(r.status)}
            {r.needs_completion ? <Status tone="warning">À compléter</Status> : null}
          </div>
        ),
      },
      { key: "pay", label: "Paiement", render: (r) => badge(r.payment_status) },
    ],
  },
  "/logements": {
    table: "hotel_units",
    pole: "Paramètres & Tarifs",
    title: "Hébergements",
    addLabel: "Nouvel hébergement",
    description:
      "Vos gîtes, chambres, lodges et suites : capacité, prix de base, forfait ménage et caution. Le prix de base s'applique hors saison tarifaire.",
    kpis: ({ rows }) => [
      {
        label: "Hébergements ouverts",
        value: String(rows.filter((r) => r.active !== false).length),
      },
      {
        label: "Capacité totale",
        value: `${rows.filter((r) => r.active !== false).reduce((s, r) => s + num(r.capacity), 0)} pers.`,
      },
      {
        label: "Prix de base moyen",
        value: eur(rows.length ? rows.reduce((s, r) => s + num(r.base_rate), 0) / rows.length : 0),
      },
    ],
    cols: () => [
      {
        key: "code",
        label: "Réf.",
        render: (r) => <span className="font-mono text-xs">{txt(r.code)}</span>,
      },
      { key: "name", label: "Hébergement", render: (r) => <strong>{txt(r.name)}</strong> },
      { key: "kind", label: "Type", render: (r) => txt(r.kind) },
      {
        key: "capacity",
        label: "Capacité",
        align: "right",
        render: (r) => `${num(r.capacity)} pers.`,
      },
      {
        key: "base_rate",
        label: "Prix de base",
        align: "right",
        render: (r) => eur(num(r.base_rate)),
      },
      {
        key: "cleaning_fee",
        label: "Ménage",
        align: "right",
        render: (r) => eur(num(r.cleaning_fee)),
      },
      {
        key: "deposit",
        label: "Caution",
        align: "right",
        render: (r) => (r.deposit_amount === null ? "Par défaut" : eur(num(r.deposit_amount))),
      },
      {
        key: "active",
        label: "État",
        render: (r) => (
          <Status tone={r.active === false ? "danger" : "success"}>
            {r.active === false ? "Fermé" : "Ouvert"}
          </Status>
        ),
      },
    ],
  },
  "/saisons": {
    table: "hotel_seasons",
    pole: "Paramètres & Tarifs",
    title: "Saisons tarifaires",
    addLabel: "Nouvelle saison",
    description:
      "Basse, moyenne, haute saison, fêtes, week-ends… Chaque nuit d'un séjour prend le prix de la saison qui la couvre ; si deux saisons se chevauchent, la priorité la plus haute l'emporte.",
    notice: (
      <p className="mb-4 rounded-md bg-info-soft p-3 text-sm">
        Après avoir créé vos saisons, renseignez les prix de chaque hébergement dans{" "}
        <Link to="/grille-tarifaire" className="underline">
          Grille tarifaire
        </Link>
        .
      </p>
    ),
    cols: () => [
      { key: "name", label: "Saison", render: (r) => <strong>{txt(r.name)}</strong> },
      { key: "from", label: "Du", render: (r) => day(r.starts_on) },
      { key: "to", label: "Au", render: (r) => day(r.ends_on) },
      { key: "priority", label: "Priorité", align: "right", render: (r) => num(r.priority) },
      {
        key: "min",
        label: "Séjour min.",
        align: "right",
        render: (r) => (r.min_nights ? `${num(r.min_nights)} nuits` : "—"),
      },
    ],
  },
  "/grille-tarifaire": {
    table: "hotel_rates",
    pole: "Paramètres & Tarifs",
    title: "Grille tarifaire",
    addLabel: "Nouveau tarif",
    description:
      "Le prix d'une nuit pour chaque hébergement et chaque saison. Sans tarif pour une saison, le prix de base de l'hébergement s'applique.",
    needs: ["hotel_units", "hotel_seasons"],
    cols: (ctx) => [
      { key: "unit", label: "Hébergement", render: (r) => refLabel(ctx, "hotel_units", r.unit_id) },
      {
        key: "season",
        label: "Saison",
        render: (r) => refLabel(ctx, "hotel_seasons", r.season_id),
      },
      {
        key: "rate",
        label: "Prix par nuit",
        align: "right",
        render: (r) => <strong>{eur(num(r.nightly_rate))}</strong>,
      },
      {
        key: "base",
        label: "Écart / prix de base",
        align: "right",
        render: (r) => {
          const base = num(ctx.refs.hotel_units?.find((u) => u.id === r.unit_id)?.base_rate);
          return base
            ? `${num(r.nightly_rate) >= base ? "+" : ""}${Math.round(((num(r.nightly_rate) - base) / base) * 100)} %`
            : "—";
        },
      },
    ],
  },
  "/canaux": {
    table: "hotel_channels",
    pole: "Paramètres & Tarifs",
    title: "Canaux & commissions",
    addLabel: "Nouveau canal",
    description:
      "Airbnb, Booking.com, Abritel, réservation directe… La commission est calculée sur nuitées + ménage. Les taux proposés sont indicatifs : alignez-les sur vos contrats.",
    cols: () => [
      { key: "name", label: "Canal", render: (r) => <strong>{txt(r.name)}</strong> },
      { key: "rate", label: "Commission", align: "right", render: (r) => pct(r.commission_rate) },
      {
        key: "tax",
        label: "Taxe de séjour",
        render: (r) =>
          r.collects_tourist_tax ? "Collectée par la plateforme" : "Collectée par vous",
      },
      {
        key: "active",
        label: "État",
        render: (r) => (
          <Status tone={r.active === false ? "danger" : "success"}>
            {r.active === false ? "Inactif" : "Actif"}
          </Status>
        ),
      },
    ],
  },
  "/prestations": {
    table: "hotel_extras",
    pole: "Paramètres & Tarifs",
    title: "Prestations annexes",
    addLabel: "Nouvelle prestation",
    description:
      "Petit-déjeuner, spa, panier d'accueil, late check-out… Ajoutées à un séjour, la quantité se calcule selon l'unité (par nuit, par personne).",
    cols: () => [
      { key: "name", label: "Prestation", render: (r) => <strong>{txt(r.name)}</strong> },
      { key: "price", label: "Prix", align: "right", render: (r) => eur(num(r.price)) },
      { key: "unit", label: "Facturé", render: (r) => txt(r.unit) },
      {
        key: "active",
        label: "État",
        render: (r) => (
          <Status tone={r.active === false ? "danger" : "success"}>
            {r.active === false ? "Retirée" : "Proposée"}
          </Status>
        ),
      },
    ],
  },
  "/extras-sejours": {
    table: "hotel_booking_extras",
    pole: "Réservations & Séjours",
    title: "Extras vendus",
    addLabel: "Ajouter un extra à un séjour",
    description:
      "Prestations ajoutées aux séjours. Le total de la réservation est recalculé à chaque ajout ou retrait.",
    needs: ["hotel_bookings", "hotel_extras"],
    kpis: ({ rows }) => [
      { label: "Extras vendus", value: String(rows.length) },
      {
        label: "CA des extras",
        value: eur(rows.reduce((s, r) => s + num(r.total), 0)),
        tone: "success",
      },
    ],
    cols: (ctx) => [
      {
        key: "booking",
        label: "Séjour",
        render: (r) =>
          `${refLabel(ctx, "hotel_bookings", r.booking_id, "ref")} · ${refLabel(ctx, "hotel_bookings", r.booking_id, "guest_name")}`,
      },
      { key: "label", label: "Prestation", render: (r) => txt(r.label) },
      { key: "qty", label: "Qté", align: "right", render: (r) => num(r.quantity) },
      { key: "pu", label: "Prix unit.", align: "right", render: (r) => eur(num(r.unit_price)) },
      {
        key: "total",
        label: "Total",
        align: "right",
        render: (r) => <strong>{eur(num(r.total))}</strong>,
      },
    ],
  },
  "/voyageurs": {
    table: "hotel_guests",
    pole: "Réservations & Séjours",
    title: "Fichier voyageurs",
    addLabel: "Nouveau voyageur",
    description:
      "Vos voyageurs, leur historique de séjours, leur dépense et leur fidélité, calculés depuis les réservations.",
    needs: ["hotel_bookings"],
    kpis: (ctx) => {
      const loyal = ctx.rows.filter((g) => staysOf(ctx, g).length >= 2).length;
      return [
        { label: "Voyageurs", value: String(ctx.rows.length) },
        { label: "Voyageurs fidèles", value: String(loyal), tone: "success" },
        {
          label: "Taux de retour",
          value: ctx.rows.length ? `${Math.round((loyal / ctx.rows.length) * 100)} %` : "—",
        },
      ];
    },
    cols: (ctx) => [
      { key: "name", label: "Voyageur", render: (r) => <strong>{txt(r.name)}</strong> },
      { key: "kind", label: "Type", render: (r) => txt(r.kind) },
      {
        key: "contact",
        label: "Contact",
        render: (r) => [r.phone, r.email].filter(Boolean).join(" · ") || "—",
      },
      { key: "stays", label: "Séjours", align: "right", render: (r) => staysOf(ctx, r).length },
      {
        key: "nights",
        label: "Nuitées",
        align: "right",
        render: (r) => staysOf(ctx, r).reduce((s, b) => s + num(b.nights), 0),
      },
      {
        key: "spent",
        label: "Total dépensé",
        align: "right",
        render: (r) => eur(staysOf(ctx, r).reduce((s, b) => s + num(b.total_ttc), 0)),
      },
      {
        key: "loyalty",
        label: "Fidélité",
        render: (r) => (
          <Status tone={staysOf(ctx, r).length >= 2 ? "success" : "info"}>
            {loyaltyOf(staysOf(ctx, r).length)}
          </Status>
        ),
      },
      {
        key: "city",
        label: "Provenance",
        render: (r) => [r.city, r.country].filter(Boolean).join(", ") || "—",
      },
    ],
  },
  "/menage": {
    table: "hotel_housekeeping",
    pole: "Intendance & Ménage",
    title: "Ménage & intendance",
    addLabel: "Nouvelle intervention",
    description:
      "Rotations de ménage, contrôles avant arrivée et maintenance, logement par logement. Les départs du jour apparaissent sur le tableau de bord.",
    needs: ["hotel_units", "hotel_bookings"],
    kpis: ({ rows }) => [
      {
        label: "À faire",
        value: String(rows.filter((r) => r.status === "À faire").length),
        tone: "warning",
      },
      {
        label: "À reprendre",
        value: String(rows.filter((r) => r.status === "À reprendre").length),
        tone: "danger",
      },
      {
        label: "Conformes",
        value: String(rows.filter((r) => r.status === "Conforme").length),
        tone: "success",
      },
    ],
    cols: (ctx) => [
      { key: "date", label: "Date", render: (r) => day(r.planned_on) },
      { key: "unit", label: "Hébergement", render: (r) => refLabel(ctx, "hotel_units", r.unit_id) },
      { key: "kind", label: "Intervention", render: (r) => txt(r.kind) },
      { key: "slot", label: "Horaire", render: (r) => txt(r.time_slot) },
      { key: "linen", label: "Linge", render: (r) => txt(r.linen) },
      { key: "status", label: "Contrôle", render: (r) => badge(r.status) },
      { key: "staff", label: "Intervenant(e)", render: (r) => txt(r.staff) },
    ],
  },
  "/arrivees-departs": {
    table: "hotel_checks",
    pole: "Intendance & Ménage",
    title: "Check-in, check-out & cautions",
    addLabel: "Nouvel état des lieux",
    description:
      "État du logement à l'entrée et à la sortie, remise des clés et décision sur la caution. Le statut de caution se règle sur la réservation.",
    needs: ["hotel_bookings"],
    cols: (ctx) => [
      { key: "date", label: "Date", render: (r) => day(r.done_on) },
      {
        key: "kind",
        label: "Type",
        render: (r) => (
          <Status tone={r.kind === "Check-in" ? "info" : "success"}>{txt(r.kind)}</Status>
        ),
      },
      {
        key: "booking",
        label: "Séjour",
        render: (r) =>
          `${refLabel(ctx, "hotel_bookings", r.booking_id, "ref")} · ${refLabel(ctx, "hotel_bookings", r.booking_id, "guest_name")}`,
      },
      {
        key: "deposit",
        label: "Caution",
        render: (r) => {
          const b = ctx.refs.hotel_bookings?.find((x) => x.id === r.booking_id);
          return b ? `${eur(num(b.security_deposit))} · ${txt(b.security_deposit_status)}` : "—";
        },
      },
      { key: "condition", label: "État", render: (r) => badge(r.condition) },
      { key: "keys", label: "Clés / codes", render: (r) => txt(r.keys) },
      { key: "decision", label: "Décision", render: (r) => txt(r.decision) },
    ],
  },
  "/linge": {
    table: "hotel_supplies",
    pole: "Logistique & Équipements",
    title: "Linge & consommables",
    addLabel: "Nouvel article",
    description:
      "Draps, serviettes, produits d'accueil, café… Le stock se calcule (initial + achats − utilisé − pertes) et passe « À commander » sous le seuil.",
    kpis: ({ rows }) => [
      { label: "Articles suivis", value: String(rows.length) },
      {
        label: "À commander",
        value: String(
          rows.filter((r) => supplyStatus(num(r.stock), num(r.min_threshold)) !== "OK").length,
        ),
        tone: "danger",
      },
    ],
    cols: () => [
      { key: "name", label: "Article", render: (r) => <strong>{txt(r.name)}</strong> },
      { key: "unit", label: "Unité", render: (r) => txt(r.unit) },
      { key: "stock", label: "Stock actuel", align: "right", render: (r) => num(r.stock) },
      { key: "min", label: "Seuil", align: "right", render: (r) => num(r.min_threshold) },
      {
        key: "status",
        label: "Statut",
        render: (r) => badge(supplyStatus(num(r.stock), num(r.min_threshold))),
      },
    ],
  },
  "/calendriers": {
    table: "hotel_calendar_links",
    pole: "Paramètres & Tarifs",
    title: "Synchronisation des calendriers",
    addLabel: "Connecter un calendrier",
    description:
      "Reliez chaque hébergement à Airbnb, Booking.com, Abritel ou Gîtes de France par leur lien iCal : les réservations des plateformes bloquent vos dates ici, et vos réservations directes bloquent les dates chez elles. Synchronisation automatique toutes les 30 minutes.",
    needs: ["hotel_units", "hotel_channels"],
    notice: (company) => <CalendarExportPanel company={company} />,
    kpis: ({ rows }) => [
      {
        label: "Calendriers connectés",
        value: String(rows.filter((r) => r.active !== false).length),
      },
      {
        label: "En erreur",
        value: String(rows.filter((r) => r.last_status === "Erreur").length),
        tone: "danger",
      },
      {
        label: "Chevauchements à vérifier",
        value: String(rows.filter((r) => r.last_status === "Conflits").length),
        tone: "warning",
      },
    ],
    cols: (ctx) => [
      { key: "unit", label: "Hébergement", render: (r) => refLabel(ctx, "hotel_units", r.unit_id) },
      {
        key: "channel",
        label: "Plateforme",
        render: (r) => refLabel(ctx, "hotel_channels", r.channel_id),
      },
      {
        key: "state",
        label: "État",
        render: (r) => (
          <Status
            tone={
              r.last_status === "OK"
                ? "success"
                : r.last_status === "Erreur"
                  ? "danger"
                  : r.last_status === "Conflits"
                    ? "warning"
                    : "info"
            }
          >
            {r.active === false ? "En pause" : txt(r.last_status)}
          </Status>
        ),
      },
      {
        key: "when",
        label: "Dernière synchro",
        render: (r) =>
          r.last_synced_at
            ? new Date(String(r.last_synced_at)).toLocaleString("fr-FR", {
                dateStyle: "short",
                timeStyle: "short",
              })
            : "—",
      },
      {
        key: "events",
        label: "Événements lus",
        align: "right",
        render: (r) => num(r.events_count),
      },
      {
        key: "msg",
        label: "Détail",
        render: (r) => <span className="text-xs">{txt(r.last_message)}</span>,
      },
    ],
  },
  "/messages": {
    table: "hotel_message_templates",
    pole: "Logistique & Équipements",
    title: "Messages voyageurs",
    addLabel: "Nouveau modèle",
    description:
      "Vos modèles de messages (confirmation, consignes d'arrivée, remerciement). Depuis une réservation, le bouton ✉ les remplit avec le nom, les dates et le montant.",
    cols: () => [
      { key: "name", label: "Modèle", render: (r) => <strong>{txt(r.name)}</strong> },
      { key: "moment", label: "Moment", render: (r) => txt(r.moment) },
      { key: "subject", label: "Objet", render: (r) => txt(r.subject) },
    ],
  },
};

function staysOf(ctx: Ctx, guest: HotelRow) {
  return (ctx.refs.hotel_bookings ?? []).filter(
    (b) =>
      !["Annulée", "No-show"].includes(String(b.status)) &&
      (b.guest_id === guest.id ||
        (!b.guest_id && String(b.guest_name).toLowerCase() === String(guest.name).toLowerCase())),
  );
}

function formValue(f: HotelField, row: HotelRow | null): string {
  const v = hcell(row, f.key);
  if (v === null || v === undefined) {
    if (!row && f.kind === "date" && ["planned_on", "done_on"].includes(f.key)) return today();
    if (!row && f.key === "status")
      return f.options?.includes("Confirmée") ? "Confirmée" : (f.options?.[0] ?? "");
    if (!row && f.key === "payment_status") return "En attente";
    if (!row && f.key === "adults") return "2";
    return "";
  }
  if (f.kind === "percent") return String(Math.round(num(v) * 10000) / 100);
  return String(v);
}

function FieldInput({ f, row, refs }: { f: HotelField; row: HotelRow | null; refs: Refs }) {
  const id = `hotel-${f.key}`;
  const common = {
    id,
    name: f.key,
    defaultValue: formValue(f, row),
    required: Boolean(f.required) && f.kind !== "bool",
  };
  let input: ReactNode;
  if (f.kind === "textarea") input = <Textarea {...common} rows={f.key === "body" ? 8 : 3} />;
  else if (f.kind === "select")
    input = (
      <select {...common} className="native-select w-full">
        {!f.required && <option value="">—</option>}
        {(f.options ?? []).map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  else if (f.kind === "ref" && f.ref)
    input = (
      <select {...common} className="native-select w-full">
        <option value="">—</option>
        {(refs[f.ref.table] ?? []).map((r) => (
          <option key={r.id} value={r.id}>
            {txt(hcell(r, f.ref!.label))}
            {f.ref!.table === "hotel_bookings" ? ` · ${txt(r.guest_name)} · ${day(r.arrival)}` : ""}
          </option>
        ))}
      </select>
    );
  else if (f.kind === "bool")
    input = (
      <input
        id={id}
        name={f.key}
        type="checkbox"
        defaultChecked={
          row
            ? hcell(row, f.key) === true ||
              (hcell(row, f.key) !== false &&
                !["collects_tourist_tax", "import_blocked"].includes(f.key))
            : !["collects_tourist_tax", "import_blocked"].includes(f.key)
        }
        className="h-4 w-4"
      />
    );
  else
    input = (
      <Input
        {...common}
        type={
          f.kind === "date"
            ? "date"
            : ["number", "money", "percent"].includes(f.kind)
              ? "number"
              : f.key === "email"
                ? "email"
                : "text"
        }
        step={f.kind === "number" ? "1" : "0.01"}
        min={["number", "money", "percent"].includes(f.kind) ? 0 : undefined}
        max={f.kind === "percent" ? 100 : undefined}
      />
    );
  return (
    <div className={f.kind === "textarea" ? "sm:col-span-2" : ""}>
      <Label htmlFor={id}>
        {f.label}
        {f.required ? " *" : ""}
      </Label>
      <div className="mt-1">{input}</div>
      {f.hint && <p className="mt-1 text-xs text-muted-foreground">{f.hint}</p>}
    </div>
  );
}

export function useHotelRefs(companyId: string, tables: readonly HotelTable[]) {
  const list = useServerFn(listHotel);
  return useQuery({
    queryKey: ["hotel-refs", companyId, ...tables],
    queryFn: async () =>
      Object.fromEntries(
        await Promise.all(
          tables.map(async (t) => [t, await list({ data: { table: t, companyId } })] as const),
        ),
      ) as Refs,
    enabled: tables.length > 0,
  });
}

export function HotelModule({ company, path }: { company: Company; path: string }) {
  const def = HOTEL_MODULES[path]!;
  const title =
    hotelProfile((company as { trade_keys?: string[] | null }).trade_keys ?? null).rename[path] ??
    def.title;
  const list = useServerFn(listHotel),
    save = useServerFn(saveHotel),
    remove = useServerFn(deleteHotel);
  const qc = useQueryClient();
  const main = useQuery({
    queryKey: ["hotel", company.id, def.table],
    queryFn: () => list({ data: { table: def.table, companyId: company.id } }),
  });
  const needs = def.needs ?? [];
  const extra = useHotelRefs(company.id, needs);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<HotelRow | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [messageFor, setMessageFor] = useState<HotelRow | null>(null);
  const ctx: Ctx = { rows: main.data ?? [], refs: extra.data ?? {} };
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q
      ? ctx.rows.filter((r) =>
          Object.values(r).some((v) =>
            String(v ?? "")
              .toLowerCase()
              .includes(q),
          ),
        )
      : ctx.rows;
  }, [ctx.rows, search]);
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["hotel", company.id] }),
      qc.invalidateQueries({ queryKey: ["hotel-refs", company.id] }),
    ]);
  const conflicts =
    def.table === "hotel_bookings"
      ? findOverbookings(
          ctx.rows.map((r) => ({
            id: r.id,
            ref: String(r.ref ?? ""),
            unit_id: String(r.unit_id),
            arrival: String(r.arrival),
            departure: String(r.departure),
            status: String(r.status),
          })),
        )
      : [];

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      values: Record<string, unknown> = {};
    for (const f of HOTEL_FIELDS[def.table])
      values[f.key] = f.kind === "bool" ? form.get(f.key) === "on" : (form.get(f.key) ?? "");
    setBusy(true);
    setError("");
    try {
      const row = await save({
        data: {
          table: def.table,
          companyId: company.id,
          ...(editing?.id ? { id: editing.id } : {}),
          values,
        },
      });
      await refresh();
      setNotice(
        row._warnings
          ? `Enregistré. Attention : ${String(row._warnings)}`
          : row.total_ttc !== undefined
            ? `Enregistré : ${txt(row.ref)} · total ${eur(num(row.total_ttc))}`
            : "",
      );
      setEditing(undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  }
  async function del(r: HotelRow) {
    if (!window.confirm("Supprimer cette ligne ? Cette action est définitive.")) return;
    try {
      await remove({ data: { table: def.table, companyId: company.id, id: r.id } });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Suppression impossible");
    }
  }

  const actionCol: Col<HotelRow> = {
    key: "_a",
    label: "",
    render: (r) => (
      <div className="flex items-center gap-1">
        {def.table === "hotel_bookings" && (
          <>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Message au voyageur"
              title="Message au voyageur"
              onClick={() => setMessageFor(r)}
            >
              <Mail />
            </Button>
            <StayInvoiceButton
              company={company}
              row={r}
              onDone={(m) => {
                setNotice(m);
                refresh();
              }}
              onError={setError}
            />
          </>
        )}
        <Button
          size="sm"
          variant="ghost"
          aria-label="Modifier"
          onClick={() => {
            setError("");
            setEditing(r);
          }}
        >
          <Pencil />
        </Button>
        <Button size="sm" variant="ghost" aria-label="Supprimer" onClick={() => del(r)}>
          <Trash2 />
        </Button>
      </div>
    ),
  };

  return (
    <>
      <PageHeader
        pole={def.pole}
        title={title}
        description={def.description}
        actions={
          <Button
            onClick={() => {
              setError("");
              setEditing(null);
            }}
          >
            <Plus /> {def.addLabel}
          </Button>
        }
      />
      {typeof def.notice === "function" ? def.notice(company) : def.notice}
      {conflicts.length > 0 && (
        <p role="alert" className="mb-4 rounded-md bg-danger-soft p-3 text-sm text-destructive">
          ⚠ Surbooking : {conflicts.map(([a, b]) => `${a.ref} et ${b.ref}`).join(", ")} se
          chevauchent.
        </p>
      )}
      {def.kpis && (
        <KpiGrid>
          {def.kpis(ctx).map((k) => (
            <Kpi
              key={k.label}
              label={k.label}
              value={main.isPending ? "…" : k.value}
              {...(k.tone ? { tone: k.tone } : {})}
            />
          ))}
        </KpiGrid>
      )}
      {notice && (
        <p role="status" className="mb-4 rounded-md bg-success-soft p-3 text-sm">
          {notice}
        </p>
      )}
      {error && editing === undefined && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {error}
        </p>
      )}
      <Panel
        title={`${rows.length} ligne${rows.length > 1 ? "s" : ""}`}
        actions={
          <div className="relative">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Rechercher"
              placeholder="Rechercher…"
              className="h-9 w-56 pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        }
      >
        {main.isPending ? (
          <p role="status" className="p-4 text-sm">
            Chargement…
          </p>
        ) : main.error ? (
          <div role="alert" className="p-4 text-sm">
            Données indisponibles.{" "}
            <Button variant="link" onClick={() => main.refetch()}>
              Réessayer
            </Button>
          </div>
        ) : rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            Aucune ligne pour l'instant. Cliquez sur « {def.addLabel} ».
          </p>
        ) : (
          <DataTable rows={rows} cols={[...def.cols(ctx), actionCol]} />
        )}
      </Panel>
      <Dialog open={editing !== undefined} onOpenChange={(o) => !o && setEditing(undefined)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing
                ? `Modifier ${txt(editing.ref ?? editing.name ?? editing.label ?? "")}`
                : def.addLabel}
            </DialogTitle>
            <DialogDescription>
              {def.table === "hotel_bookings"
                ? "Les montants (nuitées, ménage, taxe de séjour, commission, total) sont calculés à l'enregistrement."
                : "Les champs marqués * sont obligatoires."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {HOTEL_FIELDS[def.table].map((f) => (
                <FieldInput key={f.key} f={f} row={editing ?? null} refs={ctx.refs} />
              ))}
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditing(undefined)}>
                Annuler
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Enregistrement…" : "Enregistrer"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {messageFor && (
        <GuestMessages
          company={company}
          booking={messageFor}
          units={ctx.refs.hotel_units ?? []}
          guests={ctx.refs.hotel_guests ?? []}
          onClose={() => setMessageFor(null)}
        />
      )}
    </>
  );
}

function StayInvoiceButton({
  company,
  row,
  onDone,
  onError,
}: {
  company: Company;
  row: HotelRow;
  onDone: (m: string) => void;
  onError: (m: string) => void;
}) {
  const create = useServerFn(createStayInvoice);
  const [busy, setBusy] = useState(false);
  if (row.invoice_id)
    return (
      <Button size="sm" variant="ghost" asChild title="Facture créée">
        <Link to="/factures" aria-label="Voir la facture">
          <Receipt className="text-success" />
        </Link>
      </Button>
    );
  if (["Annulée", "No-show"].includes(String(row.status))) return null;
  async function go() {
    const vat =
      company.tva_regime === "reel" &&
      window.confirm(
        "Votre activité est assujettie à la TVA. Facturer au taux para-hôtelier de 10 % ?\n(Annuler = facture sans TVA, location meublée exonérée)",
      )
        ? 10
        : 0;
    setBusy(true);
    try {
      const r = await create({ data: { companyId: company.id, bookingId: row.id, vatRate: vat } });
      onDone(
        `Brouillon de facture créé (${eur(r.totalTtc)}) : relisez-le et émettez-le depuis Factures.`,
      );
    } catch (e) {
      onError(e instanceof Error ? e.message : "Facture impossible");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-label="Créer la facture du séjour"
      title="Créer la facture du séjour"
      disabled={busy}
      onClick={go}
    >
      <Receipt />
    </Button>
  );
}

function GuestMessages({
  company,
  booking,
  units,
  guests,
  onClose,
}: {
  company: Company;
  booking: HotelRow;
  units: HotelRow[];
  guests: HotelRow[];
  onClose: () => void;
}) {
  const list = useServerFn(listHotel);
  const readSettings = useServerFn(getHotelSettings);
  const templates = useQuery({
    queryKey: ["hotel", company.id, "hotel_message_templates"],
    queryFn: () => list({ data: { table: "hotel_message_templates", companyId: company.id } }),
  });
  const settings = useQuery({
    queryKey: ["hotel-settings", company.id],
    queryFn: () => readSettings({ data: { companyId: company.id } }),
  });
  const guest = guests.find((g) => g.id === booking.guest_id);
  const vars: Record<string, string> = {
    voyageur: txt(booking.guest_name),
    hebergement: txt(units.find((u) => u.id === booking.unit_id)?.name),
    arrivee: day(booking.arrival),
    depart: day(booking.departure),
    total: eur(num(booking.total_ttc)),
    checkin: settings.data?.checkin_time ?? "16:00",
    checkout: settings.data?.checkout_time ?? "10:00",
    etablissement: settings.data?.establishment_name || company.name,
    ref: txt(booking.ref),
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Messages pour {vars["voyageur"]}</DialogTitle>
          <DialogDescription>
            Modèles remplis avec ce séjour. Copiez-les ou ouvrez-les dans votre messagerie.
          </DialogDescription>
        </DialogHeader>
        {(templates.data ?? []).map((t) => {
          const subject = fillTemplate(String(t.subject ?? ""), vars),
            body = fillTemplate(String(t.body ?? ""), vars);
          return (
            <div key={t.id} className="space-y-2 rounded-md border p-3">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-sm">{txt(t.name)}</strong>
                <span className="text-xs text-muted-foreground">{txt(t.moment)}</span>
              </div>
              <p className="text-sm font-medium">{subject}</p>
              <pre className="whitespace-pre-wrap rounded bg-muted p-2 text-xs">{body}</pre>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigator.clipboard?.writeText(`${subject}\n\n${body}`)}
                >
                  Copier
                </Button>
                {guest?.email ? (
                  <Button size="sm" variant="outline" asChild>
                    <a
                      href={`mailto:${String(guest.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}
                    >
                      Ouvrir dans la messagerie
                    </a>
                  </Button>
                ) : null}
              </div>
            </div>
          );
        })}
        {templates.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Aucun modèle : créez-en dans Messages voyageurs.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Liens d'export de chaque hébergement + bouton « Synchroniser maintenant ». */
function CalendarExportPanel({ company }: { company: Company }) {
  const units = useHotelRefs(company.id, ["hotel_units"]);
  const sync = useServerFn(syncCalendarsNow);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState("");
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://lenk-auto.netlify.app";
  async function go() {
    setBusy(true);
    setMsg("");
    try {
      const r = await sync({ data: { companyId: company.id } });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["hotel", company.id] }),
        qc.invalidateQueries({ queryKey: ["hotel-refs", company.id] }),
      ]);
      setMsg(
        r.links === 0
          ? "Aucun calendrier connecté pour l'instant."
          : `${r.links} calendrier(s) lu(s) : ${r.created} réservation(s) importée(s), ${r.moved} modifiée(s), ${r.cancelled} annulée(s)${r.conflicts ? `, ${r.conflicts} chevauchement(s) à vérifier` : ""}${r.errors ? `, ${r.errors} en erreur` : ""}.`,
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Synchronisation impossible");
    } finally {
      setBusy(false);
    }
  }
  const list = (units.data?.hotel_units ?? []).filter((u) => u.active !== false);
  return (
    <div className="mb-4 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <Panel
        title="Vos liens à coller dans les plateformes"
        subtitle="Ils publient seulement les nuits réservées, sans nom ni prix"
      >
        <div className="divide-y">
          {list.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">Créez d'abord vos hébergements.</p>
          ) : (
            list.map((u) => {
              const link = `${origin}/api/hotel-ical?t=${String(u.ical_token ?? "")}`;
              return (
                <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{txt(u.name)}</p>
                    <p className="truncate font-mono text-[11px] text-muted-foreground">
                      {u.ical_token ? link : "Lien disponible après la mise à jour de la base"}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!u.ical_token}
                    onClick={() => {
                      navigator.clipboard?.writeText(link);
                      setCopied(u.id);
                    }}
                  >
                    {copied === u.id ? "Copié ✓" : "Copier le lien"}
                  </Button>
                </div>
              );
            })
          )}
        </div>
      </Panel>
      <Panel title="Comment faire">
        <ol className="list-decimal space-y-2 p-4 pl-8 text-sm">
          <li>
            Sur la plateforme, copiez le lien « Exporter le calendrier » de l'hébergement, puis
            cliquez sur « {HOTEL_MODULES["/calendriers"]!.addLabel} » ci-dessous.
          </li>
          <li>
            Toujours sur la plateforme, choisissez « Importer un calendrier » et collez le lien LENK
            OS de cet hébergement.
          </li>
          <li>
            Les réservations importées arrivent « à compléter » : indiquez les voyageurs et le prix,
            le reste se calcule seul.
          </li>
        </ol>
        <div className="flex flex-wrap items-center gap-3 border-t p-4">
          <Button onClick={go} disabled={busy}>
            {busy ? "Synchronisation…" : "Synchroniser maintenant"}
          </Button>
          {msg && (
            <span role="status" className="text-sm">
              {msg}
            </span>
          )}
        </div>
        <p className="px-4 pb-4 text-xs text-muted-foreground">
          iCal ne transmet que les dates : la mise à jour prend de quelques minutes à une heure
          selon la plateforme. Deux demandes presque simultanées restent donc possibles ; LENK OS
          refuse alors le second séjour et vous le signale.
        </p>
      </Panel>
    </div>
  );
}
