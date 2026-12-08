import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ClipboardCopy,
  ExternalLink,
  FileDown,
  FileText,
  Pencil,
  Plus,
  Receipt,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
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
import { deleteAuto, getAutoSettings, listAuto, saveAuto } from "@/lib/auto.functions";
import { draftListing } from "@/lib/auto-ai.functions";
import {
  ANTS_PRO_URL,
  AUTO_FIELDS,
  acell,
  sivSheet,
  consignmentFloor,
  feeAmount,
  fleetDue,
  matchLead,
  autoProfile,
  daysInStock,
  type AutoField,
  type AutoRow,
  type AutoTable,
} from "@/lib/auto";
import { eur } from "@/lib/fmt";
import { AutoVoiceVehicle } from "./AutoVoiceVehicle";
import type { Company } from "@/types/btp";

const num = (v: unknown) => Number(v ?? 0) || 0;
const txt = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
export const aday = (v: unknown) =>
  v ? new Date(`${String(v).slice(0, 10)}T00:00:00`).toLocaleDateString("fr-FR") : "—";
const today = () => new Date().toISOString().slice(0, 10);

export type AutoRefs = Partial<Record<AutoTable, AutoRow[]>>;
type Ctx = { rows: AutoRow[]; refs: AutoRefs };
type Tone = "success" | "warning" | "danger" | "info";
type ModuleDef = {
  table: AutoTable;
  pole: string;
  title: string;
  description: string;
  addLabel: string;
  needs?: AutoTable[];
  /** Filtre des lignes affichées (même table, autre vue). */
  filter?: (r: AutoRow) => boolean;
  /** Valeurs pré-remplies d'une nouvelle ligne. */
  defaults?: Record<string, string | number | boolean>;
  cols: (ctx: Ctx) => Col<AutoRow>[];
  kpis?: (ctx: Ctx) => { label: string; value: string; tone?: Tone }[];
  notice?: ReactNode;
};

const statusTone = (s: unknown): Tone =>
  ["Vendu / Livré", "Payée", "Payé", "Validée", "Active", "Clôturée"].includes(String(s))
    ? "success"
    : ["Annulée", "Annulé / Restitué", "Refusée", "Sinistre en cours", "Expirée"].includes(
          String(s),
        )
      ? "danger"
      : [
            "Réservé (Acompte)",
            "En attente",
            "Acompte reçu",
            "À faire",
            "À payer",
            "En préparation atelier",
            "En transit / Arrivage",
          ].includes(String(s))
        ? "warning"
        : "info";
const badge = (s: unknown) => <Status tone={statusTone(s)}>{txt(s)}</Status>;
const vehicleLabel = (v: AutoRow | undefined) =>
  v
    ? `${txt(v.ref)} · ${[v.make, v.model].filter(Boolean).join(" ")}${v.plate ? ` · ${String(v.plate)}` : ""}`
    : "—";
const carOf = (ctx: Ctx, id: unknown) => ctx.refs.auto_vehicles?.find((v) => v.id === id);
const sold = (r: AutoRow) => r.status === "Vendu / Livré";
const inStock = (r: AutoRow) => !["Vendu / Livré", "Annulé / Restitué"].includes(String(r.status));

export const AUTO_MODULES: Record<string, ModuleDef> = {
  /* ───────────── Volet Garage ───────────── */
  "/clients-atelier": {
    table: "auto_parties",
    pole: "Atelier client",
    title: "Clients de l'atelier",
    addLabel: "Nouveau client",
    description:
      "Votre fichier clients : coordonnées, véhicules, rendez-vous et devis. L'e-mail sert aux confirmations et aux rappels de rendez-vous.",
    filter: (r) => r.relation === "Client atelier",
    defaults: { relation: "Client atelier", legal_status: "Particulier" },
    kpis: ({ rows }) => [
      { label: "Clients", value: String(rows.length) },
      {
        label: "Avec e-mail (rappels)",
        value: String(rows.filter((r) => String(r.email ?? "").includes("@")).length),
      },
      {
        label: "Professionnels",
        value: String(rows.filter((r) => r.legal_status === "Professionnel").length),
      },
    ],
    cols: () => [
      { key: "name", label: "Client", render: (r) => txt(r.name) },
      { key: "phone", label: "Téléphone", render: (r) => txt(r.phone) },
      { key: "email", label: "E-mail", render: (r) => txt(r.email) },
      { key: "city", label: "Ville", render: (r) => txt(r.city) },
      { key: "status", label: "Statut", render: (r) => txt(r.legal_status) },
    ],
  },
  "/vehicules-clients": {
    table: "auto_customer_vehicles",
    pole: "Atelier client",
    title: "Véhicules des clients",
    addLabel: "Nouveau véhicule client",
    description:
      "Les véhicules de vos clients et leur historique : kilométrage, prochain entretien, contrôle technique. Les échéances à 30 jours sont signalées.",
    needs: ["auto_parties"],
    kpis: ({ rows }) => [
      { label: "Véhicules", value: String(rows.length) },
      {
        label: "Entretien ou CT sous 30 jours",
        value: String(rows.filter((r) => fleetDue(r).length > 0).length),
        tone: "warning",
      },
    ],
    cols: () => [
      {
        key: "plate",
        label: "Immat.",
        render: (r) => <span className="font-mono text-xs">{txt(r.plate)}</span>,
      },
      {
        key: "car",
        label: "Véhicule",
        render: (r) => [r.make, r.model, r.version].filter(Boolean).join(" ") || "—",
      },
      { key: "client", label: "Client", render: (r) => txt(r.client_name) },
      {
        key: "km",
        label: "Km",
        align: "right",
        render: (r) => (r.mileage ? num(r.mileage).toLocaleString("fr-FR") : "—"),
      },
      {
        key: "due",
        label: "Échéances",
        render: (r) => {
          const d = fleetDue(r);
          return d.length ? <span className="text-warning">{d.join(", ")}</span> : "—";
        },
      },
    ],
  },
  "/vehicules-garage": {
    table: "auto_garage_cars",
    pole: "Atelier client",
    title: "Véhicules de courtoisie & location",
    addLabel: "Ajouter un véhicule",
    description:
      "Les véhicules que vous prêtez à vos clients pendant les travaux ou que vous louez. Le statut (prêté, loué, disponible) se met à jour avec les prêts et les locations.",
    kpis: ({ rows }) => [
      { label: "Véhicules", value: String(rows.length) },
      {
        label: "Disponibles",
        value: String(rows.filter((r) => r.status === "Disponible").length),
        tone: "success",
      },
      {
        label: "Prêtés",
        value: String(rows.filter((r) => r.status === "Prêté").length),
        tone: "warning",
      },
      {
        label: "Loués",
        value: String(rows.filter((r) => r.status === "Loué").length),
        tone: "warning",
      },
    ],
    cols: () => [
      {
        key: "plate",
        label: "Immat.",
        render: (r) => <span className="font-mono text-xs">{txt(r.plate)}</span>,
      },
      {
        key: "car",
        label: "Véhicule",
        render: (r) => [r.make, r.model].filter(Boolean).join(" ") || "—",
      },
      { key: "usage", label: "Usage", render: (r) => txt(r.usage) },
      {
        key: "rate",
        label: "€ / jour",
        align: "right",
        render: (r) => (r.daily_rate ? eur(num(r.daily_rate)) : "—"),
      },
      {
        key: "km",
        label: "Km",
        align: "right",
        render: (r) => (r.mileage ? num(r.mileage).toLocaleString("fr-FR") : "—"),
      },
      {
        key: "status",
        label: "Statut",
        render: (r) =>
          badge(
            r.status === "Disponible"
              ? "Active"
              : r.status === "Immobilisé"
                ? "Annulée"
                : "À faire",
          ),
      },
    ],
  },
  "/prets-courtoisie": {
    table: "auto_loans",
    pole: "Atelier client",
    title: "Prêts de courtoisie",
    addLabel: "Nouveau prêt",
    description:
      "Qui a quel véhicule de courtoisie, depuis quand, avec quel kilométrage, quel carburant et dans quel état. Les retours en retard sont signalés.",
    needs: ["auto_garage_cars", "auto_parties"],
    kpis: ({ rows }) => {
      const open = rows.filter((r) => r.status === "En cours");
      return [
        { label: "Prêts en cours", value: String(open.length) },
        {
          label: "Retours en retard",
          value: String(
            open.filter((r) => r.due_back_on && String(r.due_back_on) < today()).length,
          ),
          tone: "danger",
        },
        {
          label: "Prêts cette année",
          value: String(
            rows.filter((r) => String(r.out_on).slice(0, 4) === today().slice(0, 4)).length,
          ),
        },
      ];
    },
    cols: (ctx) => [
      {
        key: "car",
        label: "Véhicule",
        render: (r) => {
          const c = ctx.refs.auto_garage_cars?.find((x) => x.id === r.car_id);
          return c ? `${txt(c.plate)} · ${[c.make, c.model].filter(Boolean).join(" ")}` : "—";
        },
      },
      { key: "client", label: "Client", render: (r) => txt(r.client_name) },
      { key: "out", label: "Prêté le", render: (r) => aday(r.out_on) },
      {
        key: "back",
        label: "Retour",
        render: (r) =>
          r.back_on ? (
            aday(r.back_on)
          ) : r.due_back_on && String(r.due_back_on) < today() ? (
            <span className="text-destructive">prévu {aday(r.due_back_on)}</span>
          ) : (
            `prévu ${aday(r.due_back_on)}`
          ),
      },
      {
        key: "km",
        label: "Km parcourus",
        align: "right",
        render: (r) =>
          r.km_in && r.km_out ? (num(r.km_in) - num(r.km_out)).toLocaleString("fr-FR") : "—",
      },
      {
        key: "status",
        label: "Statut",
        render: (r) => badge(r.status === "Rendu" ? "Clôturée" : "En attente"),
      },
    ],
  },
  "/locations": {
    table: "auto_rentals",
    pole: "Atelier client",
    title: "Locations de véhicules",
    addLabel: "Nouvelle location",
    description:
      "À qui vous avez loué, combien de temps et ce que ça vous a rapporté. Le nombre de jours et le montant se calculent seuls (jours x tarif + frais).",
    needs: ["auto_garage_cars", "auto_parties"],
    kpis: ({ rows }) => {
      const ok = rows.filter((r) => r.status !== "Annulée");
      const month = today().slice(0, 7),
        year = today().slice(0, 4);
      const sum = (l: AutoRow[]) => l.reduce((t, r) => t + num(r.amount), 0);
      return [
        {
          label: "Chiffre du mois",
          value: eur(sum(ok.filter((r) => String(r.starts_on).startsWith(month)))),
          tone: "success",
        },
        {
          label: "Chiffre de l'année",
          value: eur(sum(ok.filter((r) => String(r.starts_on).startsWith(year)))),
        },
        {
          label: "Jours loués (année)",
          value: String(
            ok
              .filter((r) => String(r.starts_on).startsWith(year))
              .reduce((t, r) => t + num(r.days), 0),
          ),
        },
        {
          label: "Impayées",
          value: eur(sum(ok.filter((r) => !r.paid && r.status === "Terminée"))),
          tone: "danger",
        },
      ];
    },
    cols: (ctx) => [
      {
        key: "ref",
        label: "N°",
        render: (r) => <span className="font-mono text-xs">{txt(r.ref)}</span>,
      },
      {
        key: "car",
        label: "Véhicule",
        render: (r) => {
          const c = ctx.refs.auto_garage_cars?.find((x) => x.id === r.car_id);
          return c ? `${txt(c.plate)} · ${[c.make, c.model].filter(Boolean).join(" ")}` : "—";
        },
      },
      { key: "client", label: "Locataire", render: (r) => txt(r.client_name) },
      {
        key: "period",
        label: "Période",
        render: (r) => `${aday(r.starts_on)} → ${aday(r.ends_on)}`,
      },
      { key: "days", label: "Jours", align: "right", render: (r) => txt(r.days) },
      { key: "amount", label: "Montant", align: "right", render: (r) => eur(num(r.amount)) },
      { key: "paid", label: "Payée", render: (r) => (r.paid ? "Oui" : "Non") },
      {
        key: "status",
        label: "Statut",
        render: (r) =>
          badge(
            r.status === "Terminée"
              ? "Clôturée"
              : r.status === "Annulée"
                ? "Annulée"
                : "En attente",
          ),
      },
    ],
  },
  "/dechets": {
    table: "auto_waste",
    pole: "Atelier client",
    title: "Registre des déchets",
    addLabel: "Ajouter un déchet",
    description:
      "Huiles usagées, filtres, batteries, liquides, solvants, pneus… Ce que vous stockez, qui l'enlève et le numéro de bordereau. Les déchets dangereux se suivent sur Trackdéchets.",
    defaults: { hazardous: true, unit: "L", status: "Stocké" },
    notice: (
      <span>
        Les déchets dangereux (huiles, filtres à huile, batteries, liquides de frein et de
        refroidissement, solvants, aérosols) doivent être remis à un collecteur agréé avec un
        bordereau de suivi, établi sur{" "}
        <a
          className="underline"
          href="https://trackdechets.beta.gouv.fr/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Trackdéchets
        </a>
        . Notez ici le numéro du bordereau.
      </span>
    ),
    kpis: ({ rows }) => {
      const stored = rows.filter((r) => r.status !== "Enlevé");
      const litres = (l: AutoRow[]) =>
        l.filter((r) => r.unit === "L").reduce((t, r) => t + num(r.quantity), 0);
      return [
        {
          label: "Lots en stock",
          value: String(stored.length),
          tone: stored.length ? "warning" : "success",
        },
        {
          label: "Huiles en stock (L)",
          value: String(litres(stored.filter((r) => r.kind === "Huiles usagées"))),
        },
        {
          label: "Enlevés cette année",
          value: String(
            rows.filter(
              (r) =>
                r.status === "Enlevé" &&
                String(r.collected_on ?? "").startsWith(today().slice(0, 4)),
            ).length,
          ),
          tone: "success",
        },
        {
          label: "Dangereux sans bordereau",
          value: String(
            rows.filter((r) => r.hazardous && r.status === "Enlevé" && !r.bsd_ref).length,
          ),
          tone: "danger",
        },
      ];
    },
    cols: () => [
      { key: "kind", label: "Déchet", render: (r) => `${txt(r.kind)}${r.hazardous ? " ⚠" : ""}` },
      {
        key: "qty",
        label: "Quantité",
        align: "right",
        render: (r) => `${num(r.quantity).toLocaleString("fr-FR")} ${txt(r.unit)}`,
      },
      { key: "stored", label: "Stocké le", render: (r) => aday(r.stored_on) },
      { key: "collector", label: "Collecteur", render: (r) => txt(r.collector) },
      { key: "bsd", label: "Bordereau", render: (r) => txt(r.bsd_ref) },
      {
        key: "status",
        label: "Statut",
        render: (r) => badge(r.status === "Enlevé" ? "Clôturée" : "En attente"),
      },
    ],
  },
  "/partenaires": {
    table: "auto_partners",
    pole: "Atelier client",
    title: "Fournisseurs & partenaires",
    addLabel: "Ajouter un partenaire",
    description:
      "Vos fournisseurs de pièces, peinture, pneus et lubrifiants, dépanneurs, assureurs, experts et collecteurs de déchets : comptes, contacts, conditions et lien vers leur espace de commande.",
    notice: (
      <span>
        Commande directe depuis le logiciel : la plupart des distributeurs de pièces passent par le
        catalogue TecDoc et l'échange de commandes TecCom (TecAlliance), ou par leur propre API.
        Chaque branchement demande un accord avec le fournisseur ; indiquez « Demande en cours » et
        nous le connecterons dès l'accord obtenu.
      </span>
    ),
    kpis: ({ rows }) => [
      { label: "Partenaires", value: String(rows.length) },
      {
        label: "Fournisseurs de pièces",
        value: String(rows.filter((r) => r.kind === "Pièces").length),
      },
      {
        label: "Connectés au logiciel",
        value: String(rows.filter((r) => r.api_status === "Connecté").length),
        tone: "success",
      },
    ],
    cols: () => [
      { key: "name", label: "Partenaire", render: (r) => txt(r.name) },
      { key: "kind", label: "Type", render: (r) => txt(r.kind) },
      { key: "account", label: "N° de compte", render: (r) => txt(r.account_number) },
      {
        key: "contact",
        label: "Contact",
        render: (r) => [r.contact, r.phone].filter(Boolean).join(" · ") || "—",
      },
      {
        key: "site",
        label: "Commande",
        render: (r) =>
          String(r.website ?? "").startsWith("http") ? (
            <a
              className="underline"
              href={String(r.website)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {txt(r.ordering)}
            </a>
          ) : (
            txt(r.ordering)
          ),
      },
      { key: "api", label: "Branchement", render: (r) => txt(r.api_status) },
    ],
  },
  "/livre-police": {
    table: "auto_vehicles",
    pole: "Stock & Livre de police",
    title: "Livre de police & stock VO",
    addLabel: "Entrer un véhicule",
    description:
      "Registre des objets mobiliers (art. 321-7 du Code pénal), tenu au jour le jour. Frais d'atelier, coût de revient et marges se calculent seuls depuis l'atelier et les ventes.",
    needs: ["auto_parties"],
    kpis: ({ rows }) => {
      const stock = rows.filter(inStock);
      return [
        { label: "Véhicules en parc", value: String(stock.length) },
        {
          label: "Valeur du stock (coût de revient)",
          value: eur(stock.reduce((s, r) => s + num(r.cost_price), 0)),
        },
        {
          label: "En préparation atelier",
          value: String(rows.filter((r) => r.status === "En préparation atelier").length),
          tone: "warning",
        },
        { label: "Vendus / livrés", value: String(rows.filter(sold).length), tone: "success" },
      ];
    },
    cols: () => [
      {
        key: "ref",
        label: "N° police",
        render: (r) => <span className="font-mono text-xs">{txt(r.ref)}</span>,
      },
      { key: "entry", label: "Entrée", render: (r) => aday(r.entry_date) },
      {
        key: "car",
        label: "Véhicule",
        render: (r) => (
          <div>
            <strong>{[r.make, r.model].filter(Boolean).join(" ") || "—"}</strong>
            <div className="text-xs text-muted-foreground">{txt(r.version)}</div>
          </div>
        ),
      },
      {
        key: "plate",
        label: "Immat. / VIN",
        render: (r) => (
          <div className="font-mono text-xs">
            {txt(r.plate)}
            <div className="text-muted-foreground">{txt(r.vin)}</div>
          </div>
        ),
      },
      {
        key: "km",
        label: "Km",
        align: "right",
        render: (r) => (r.mileage === null ? "—" : num(r.mileage).toLocaleString("fr-FR")),
      },
      { key: "supplier", label: "Fournisseur", render: (r) => txt(r.supplier_identity) },
      {
        key: "purchase",
        label: "Achat",
        align: "right",
        render: (r) => eur(num(r.purchase_price)),
      },
      {
        key: "workshop",
        label: "Atelier",
        align: "right",
        render: (r) => eur(num(r.workshop_costs)),
      },
      {
        key: "cost",
        label: "Coût de revient",
        align: "right",
        render: (r) => <strong>{eur(num(r.cost_price))}</strong>,
      },
      {
        key: "price",
        label: "Prix",
        align: "right",
        render: (r) =>
          r.sale_price !== null
            ? eur(num(r.sale_price))
            : r.asking_price !== null
              ? `${eur(num(r.asking_price))} affiché`
              : "—",
      },
      {
        key: "margin",
        label: "Marge nette",
        align: "right",
        render: (r) =>
          r.net_margin === null ? (
            "—"
          ) : (
            <span className={num(r.net_margin) < 0 ? "text-destructive" : "text-success"}>
              {eur(num(r.net_margin))}
            </span>
          ),
      },
      {
        key: "days",
        label: "Jours",
        align: "right",
        render: (r) => `${daysInStock(r.entry_date, r.sale_date)} j`,
      },
      { key: "status", label: "Statut", render: (r) => badge(r.status) },
    ],
  },
  "/registre-achats": {
    table: "auto_vehicles",
    pole: "Stock & Livre de police",
    title: "Registre des achats",
    addLabel: "Nouvel achat",
    description:
      "Achats, reprises et imports : vendeur identifié, justificatif, règlement et canal. Chaque achat ouvre d'office sa déclaration d'achat SIV (15 jours).",
    needs: ["auto_parties"],
    filter: (r) => r.entry_kind !== "Dépôt-vente",
    kpis: ({ rows }) => {
      const list = rows.filter((r) => r.entry_kind !== "Dépôt-vente");
      return [
        { label: "Achats enregistrés", value: String(list.length) },
        {
          label: "Montant total des achats",
          value: eur(list.reduce((s, r) => s + num(r.purchase_price), 0)),
        },
        {
          label: "Prix d'achat moyen",
          value: eur(
            list.length ? list.reduce((s, r) => s + num(r.purchase_price), 0) / list.length : 0,
          ),
        },
      ];
    },
    cols: () => [
      {
        key: "ref",
        label: "N° police",
        render: (r) => <span className="font-mono text-xs">{txt(r.ref)}</span>,
      },
      { key: "entry", label: "Date", render: (r) => aday(r.entry_date) },
      { key: "kind", label: "Type", render: (r) => txt(r.entry_kind) },
      {
        key: "car",
        label: "Véhicule",
        render: (r) => `${[r.make, r.model].filter(Boolean).join(" ")} ${txt(r.plate)}`,
      },
      { key: "channel", label: "Canal", render: (r) => txt(r.source_channel) },
      { key: "supplier", label: "Vendeur & justificatif", render: (r) => txt(r.supplier_identity) },
      { key: "pay", label: "Règlement", render: (r) => txt(r.purchase_payment) },
      {
        key: "purchase",
        label: "Prix d'achat",
        align: "right",
        render: (r) => <strong>{eur(num(r.purchase_price))}</strong>,
      },
    ],
  },
  "/atelier": {
    table: "auto_costs",
    pole: "Atelier & Préparation",
    title: "Frais & atelier",
    addLabel: "Nouvelle intervention",
    description:
      "Contrôle technique, révision, carrosserie, valeting… Chaque montant s'ajoute au coût de revient du véhicule dans le livre de police.",
    needs: ["auto_vehicles"],
    kpis: ({ rows }) => [
      { label: "Interventions", value: String(rows.length) },
      { label: "Total des frais TTC", value: eur(rows.reduce((s, r) => s + num(r.amount_ttc), 0)) },
      {
        label: "Reste à payer",
        value: eur(
          rows
            .filter((r) => r.payment_status !== "Payé")
            .reduce((s, r) => s + num(r.amount_ttc), 0),
        ),
        tone: "warning",
      },
    ],
    cols: (ctx) => [
      {
        key: "ref",
        label: "N°",
        render: (r) => <span className="font-mono text-xs">{txt(r.ref)}</span>,
      },
      { key: "date", label: "Date", render: (r) => aday(r.done_on) },
      { key: "car", label: "Véhicule", render: (r) => vehicleLabel(carOf(ctx, r.vehicle_id)) },
      { key: "kind", label: "Prestation", render: (r) => txt(r.kind) },
      { key: "provider", label: "Prestataire", render: (r) => txt(r.provider) },
      { key: "invoice", label: "Facture", render: (r) => txt(r.supplier_invoice) },
      {
        key: "amount",
        label: "Montant TTC",
        align: "right",
        render: (r) => <strong>{eur(num(r.amount_ttc))}</strong>,
      },
      { key: "pay", label: "Règlement", render: (r) => badge(r.payment_status) },
    ],
  },
  "/ventes": {
    table: "auto_sales",
    pole: "Ventes & Facturation",
    title: "Ventes, acomptes & bons de commande",
    addLabel: "Nouvelle vente",
    description:
      "Bon de commande, acompte de réservation, vente : le livre de police se met à jour seul (réservé, puis vendu / livré). Le forfait carte grise est ajouté automatiquement et la garantie est ouverte à la vente payée.",
    needs: ["auto_vehicles", "auto_parties"],
    kpis: ({ rows }) => {
      const ok = rows.filter((r) => r.status !== "Annulée");
      return [
        { label: "Ventes & acomptes", value: String(ok.length) },
        {
          label: "Total facturé TTC",
          value: eur(
            ok
              .filter((r) => r.op_type !== "Bon de commande")
              .reduce((s, r) => s + num(r.total_ttc), 0),
          ),
        },
        {
          label: "Frais SIV facturés",
          value: eur(
            ok.filter((r) => r.status === "Payée").reduce((s, r) => s + num(r.siv_fee), 0),
          ),
        },
        {
          label: "Reste à encaisser",
          value: eur(
            ok
              .filter((r) => r.status !== "Payée")
              .reduce((s, r) => s + num(r.total_ttc) - num(r.deposit), 0),
          ),
          tone: "warning",
        },
      ];
    },
    cols: (ctx) => [
      {
        key: "ref",
        label: "N°",
        render: (r) => <span className="font-mono text-xs">{txt(r.ref)}</span>,
      },
      { key: "date", label: "Date", render: (r) => aday(r.sold_on) },
      { key: "type", label: "Opération", render: (r) => txt(r.op_type) },
      { key: "buyer", label: "Acquéreur", render: (r) => txt(r.buyer_name) },
      { key: "car", label: "Véhicule", render: (r) => vehicleLabel(carOf(ctx, r.vehicle_id)) },
      {
        key: "price",
        label: "Véhicule TTC",
        align: "right",
        render: (r) => eur(num(r.vehicle_price)),
      },
      { key: "siv", label: "Frais SIV", align: "right", render: (r) => eur(num(r.siv_fee)) },
      {
        key: "total",
        label: "Total TTC",
        align: "right",
        render: (r) => <strong>{eur(num(r.total_ttc))}</strong>,
      },
      {
        key: "deposit",
        label: "Acompte",
        align: "right",
        render: (r) => (num(r.deposit) ? eur(num(r.deposit)) : "—"),
      },
      { key: "warranty", label: "Garantie", render: (r) => txt(r.warranty) },
      { key: "status", label: "Statut", render: (r) => badge(r.status) },
    ],
  },
  "/demarches-siv": {
    table: "auto_siv",
    pole: "Démarches & Conformité",
    title: "Démarches carte grise & SIV",
    addLabel: "Nouvelle démarche",
    description:
      "Déclaration d'achat sous 15 jours, changement de titulaire, certificat de non-gage, déclaration de cession… La déclaration d'achat est créée d'office à l'entrée de chaque véhicule acheté.",
    needs: ["auto_vehicles", "auto_parties"],
    kpis: ({ rows }) => {
      const t = today();
      const open = rows.filter((r) => ["À faire", "En cours"].includes(String(r.status)));
      return [
        { label: "Démarches ouvertes", value: String(open.length), tone: "warning" },
        {
          label: "En retard",
          value: String(open.filter((r) => r.due_on && String(r.due_on) < t).length),
          tone: "danger",
        },
        {
          label: "Validées",
          value: String(rows.filter((r) => r.status === "Validée").length),
          tone: "success",
        },
      ];
    },
    cols: (ctx) => [
      { key: "car", label: "Véhicule", render: (r) => vehicleLabel(carOf(ctx, r.vehicle_id)) },
      { key: "kind", label: "Démarche", render: (r) => txt(r.kind) },
      {
        key: "due",
        label: "Échéance",
        render: (r) => (
          <span
            className={
              r.due_on &&
              String(r.due_on) < today() &&
              ["À faire", "En cours"].includes(String(r.status))
                ? "font-semibold text-destructive"
                : ""
            }
          >
            {aday(r.due_on)}
          </span>
        ),
      },
      { key: "done", label: "Faite le", render: (r) => aday(r.done_on) },
      { key: "ants", label: "N° dossier", render: (r) => txt(r.ants_ref) },
      { key: "status", label: "Statut", render: (r) => badge(r.status) },
    ],
  },
  "/garanties": {
    table: "auto_warranties",
    pole: "Démarches & Conformité",
    title: "Suivi des garanties VO",
    addLabel: "Nouvelle garantie",
    description:
      "Garantie légale de conformité et extensions commerciales : date de fin calculée seule, sinistres et interventions suivis par véhicule.",
    needs: ["auto_vehicles"],
    kpis: ({ rows }) => {
      const t = today();
      const active = rows.filter((r) => r.status === "Active" && String(r.ends_on ?? "") >= t);
      return [
        { label: "Garanties en cours", value: String(active.length) },
        {
          label: "Sinistres en cours",
          value: String(rows.filter((r) => r.status === "Sinistre en cours").length),
          tone: "danger",
        },
        {
          label: "Fin dans 30 jours",
          value: String(active.filter((r) => daysInStock(t, r.ends_on) <= 30).length),
          tone: "warning",
        },
      ];
    },
    cols: (ctx) => [
      { key: "car", label: "Véhicule", render: (r) => vehicleLabel(carOf(ctx, r.vehicle_id)) },
      { key: "kind", label: "Garantie", render: (r) => txt(r.kind) },
      { key: "start", label: "Début", render: (r) => aday(r.starts_on) },
      { key: "months", label: "Durée", align: "right", render: (r) => `${num(r.months)} mois` },
      { key: "end", label: "Fin", render: (r) => aday(r.ends_on) },
      {
        key: "status",
        label: "Statut",
        render: (r) =>
          badge(
            r.status === "Active" && r.ends_on && String(r.ends_on) < today()
              ? "Expirée"
              : r.status,
          ),
      },
    ],
  },
  "/tiers": {
    table: "auto_parties",
    pole: "Ventes & Facturation",
    title: "Acquéreurs, cédants & fournisseurs",
    addLabel: "Nouveau tiers",
    description:
      "Fichier centralisé : acquéreurs, cédants particuliers, fournisseurs pro et prestataires d'atelier, avec le justificatif d'identité exigé par le livre de police.",
    needs: ["auto_vehicles"],
    kpis: ({ rows }) => [
      {
        label: "Acquéreurs",
        value: String(rows.filter((r) => r.relation === "Acquéreur VO").length),
      },
      {
        label: "Cédants & fournisseurs",
        value: String(
          rows.filter((r) => ["Cédant particulier", "Fournisseur pro"].includes(String(r.relation)))
            .length,
        ),
      },
      {
        label: "Justificatif manquant",
        value: String(
          rows.filter(
            (r) => r.relation === "Cédant particulier" && !String(r.id_document ?? "").trim(),
          ).length,
        ),
        tone: "warning",
      },
    ],
    cols: (ctx) => [
      {
        key: "ref",
        label: "Réf.",
        render: (r) => <span className="font-mono text-xs">{txt(r.ref)}</span>,
      },
      { key: "relation", label: "Relation", render: (r) => txt(r.relation) },
      { key: "name", label: "Nom / raison sociale", render: (r) => <strong>{txt(r.name)}</strong> },
      { key: "status", label: "Statut", render: (r) => txt(r.legal_status) },
      { key: "doc", label: "Justificatif", render: (r) => txt(r.id_document) },
      {
        key: "contact",
        label: "Contact",
        render: (r) => [r.phone, r.email].filter(Boolean).join(" · ") || "—",
      },
      { key: "city", label: "Ville", render: (r) => txt(r.city) },
      {
        key: "cars",
        label: "Véhicules",
        render: (r) =>
          (ctx.refs.auto_vehicles ?? [])
            .filter((v) => v.supplier_id === r.id || v.buyer_id === r.id)
            .map((v) => String(v.ref))
            .join(", ") || "—",
      },
    ],
  },
  "/depot-vente": {
    table: "auto_consignments",
    pole: "Stock & Livre de police",
    title: "Dépôt-vente",
    addLabel: "Nouveau contrat de dépôt",
    description:
      "Véhicules confiés par leur propriétaire : prix net déposant, commission, frais et échéance du mandat. Le prix plancher se calcule seul. Pensez à inscrire le véhicule au livre de police (type « Dépôt-vente »).",
    needs: ["auto_vehicles", "auto_parties"],
    kpis: ({ rows }) => {
      const open = rows.filter((r) => r.status === "En cours");
      const t = today();
      return [
        { label: "Dépôts en cours", value: String(open.length) },
        {
          label: "Commissions attendues",
          value: eur(
            open.reduce(
              (s, r) => s + feeAmount(r.commission_mode, r.commission_value, r.net_price),
              0,
            ),
          ),
          tone: "success",
        },
        {
          label: "Mandats expirés à traiter",
          value: String(open.filter((r) => r.ends_on && String(r.ends_on) < t).length),
          tone: "danger",
        },
        {
          label: "À reverser aux déposants",
          value: eur(
            rows
              .filter((r) => r.status === "Vendu" && !r.paid_on)
              .reduce((s, r) => s + num(r.net_price), 0),
          ),
          tone: "warning",
        },
      ];
    },
    cols: (ctx) => [
      {
        key: "ref",
        label: "N°",
        render: (r) => <span className="font-mono text-xs">{txt(r.ref)}</span>,
      },
      { key: "dep", label: "Déposant", render: (r) => txt(r.depositor_name) },
      { key: "car", label: "Véhicule", render: (r) => vehicleLabel(carOf(ctx, r.vehicle_id)) },
      { key: "dates", label: "Mandat", render: (r) => `${aday(r.signed_on)} → ${aday(r.ends_on)}` },
      { key: "net", label: "Net déposant", align: "right", render: (r) => eur(num(r.net_price)) },
      {
        key: "com",
        label: "Commission",
        align: "right",
        render: (r) =>
          `${eur(feeAmount(r.commission_mode, r.commission_value, r.net_price))}${r.commission_mode === "Pourcentage" ? ` (${num(r.commission_value)} %)` : ""}`,
      },
      {
        key: "floor",
        label: "Prix plancher",
        align: "right",
        render: (r) => <strong>{eur(consignmentFloor(r))}</strong>,
      },
      {
        key: "status",
        label: "Statut",
        render: (r) =>
          badge(
            r.status === "En cours" && r.ends_on && String(r.ends_on) < today()
              ? "Expiré"
              : r.status,
          ),
      },
      { key: "paid", label: "Reversé", render: (r) => aday(r.paid_on) },
    ],
  },
  "/essais": {
    table: "auto_test_drives",
    pole: "Ventes & Facturation",
    title: "Essais clients",
    addLabel: "Nouvel essai",
    description:
      "Chaque essai est tracé : client, permis vérifié, carte W garage, kilométrage au départ et au retour, vendeur et résultat.",
    needs: ["auto_vehicles", "auto_parties"],
    kpis: ({ rows }) => {
      const t = today();
      return [
        {
          label: "Essais à venir",
          value: String(
            rows.filter((r) => r.outcome === "Prévu" && String(r.driven_on) >= t).length,
          ),
        },
        {
          label: "Essais réalisés",
          value: String(
            rows.filter((r) => ["Réalisé", "Intéressé", "Commande"].includes(String(r.outcome)))
              .length,
          ),
        },
        {
          label: "Transformés en commande",
          value: String(rows.filter((r) => r.outcome === "Commande").length),
          tone: "success",
        },
        {
          label: "Permis non vérifié",
          value: String(rows.filter((r) => !r.license_checked && r.outcome !== "Annulé").length),
          tone: "danger",
        },
      ];
    },
    cols: (ctx) => [
      {
        key: "date",
        label: "Date",
        render: (r) => `${aday(r.driven_on)}${r.time_slot ? ` · ${String(r.time_slot)}` : ""}`,
      },
      { key: "client", label: "Client", render: (r) => txt(r.customer_name) },
      { key: "car", label: "Véhicule", render: (r) => vehicleLabel(carOf(ctx, r.vehicle_id)) },
      {
        key: "permis",
        label: "Permis",
        render: (r) => (
          <Status tone={r.license_checked ? "success" : "danger"}>
            {r.license_checked ? "Vérifié" : "À vérifier"}
          </Status>
        ),
      },
      { key: "w", label: "Carte W", render: (r) => txt(r.w_plate) },
      {
        key: "km",
        label: "Km parcourus",
        align: "right",
        render: (r) =>
          r.km_in !== null && r.km_out !== null && r.km_in !== undefined && r.km_out !== undefined
            ? `${num(r.km_in) - num(r.km_out)} km`
            : "—",
      },
      { key: "seller", label: "Vendeur", render: (r) => txt(r.seller) },
      { key: "outcome", label: "Résultat", render: (r) => badge(r.outcome) },
    ],
  },
  "/annonces": {
    table: "auto_listings",
    pole: "Ventes & Facturation",
    title: "Annonces",
    addLabel: "Nouvelle annonce",
    description:
      "Préparez vos annonces Leboncoin, La Centrale, site… : le bouton « Rédiger avec l'IA » écrit le titre et la description à partir de la fiche du véhicule. Relisez toujours avant de publier.",
    needs: ["auto_vehicles"],
    kpis: ({ rows }) => [
      {
        label: "Annonces publiées",
        value: String(rows.filter((r) => r.status === "Publiée").length),
      },
      {
        label: "Brouillons",
        value: String(rows.filter((r) => r.status === "Brouillon").length),
        tone: "warning",
      },
      {
        label: "Contacts reçus",
        value: String(rows.reduce((s, r) => s + num(r.contacts), 0)),
        tone: "success",
      },
    ],
    cols: (ctx) => [
      { key: "car", label: "Véhicule", render: (r) => vehicleLabel(carOf(ctx, r.vehicle_id)) },
      { key: "platform", label: "Plateforme", render: (r) => txt(r.platform) },
      {
        key: "title",
        label: "Titre",
        render: (r) => <span className="line-clamp-2 max-w-xs">{txt(r.title)}</span>,
      },
      {
        key: "price",
        label: "Prix",
        align: "right",
        render: (r) => (r.price !== null && r.price !== undefined ? eur(num(r.price)) : "—"),
      },
      {
        key: "stats",
        label: "Vues / contacts",
        align: "right",
        render: (r) => `${num(r.views)} / ${num(r.contacts)}`,
      },
      {
        key: "status",
        label: "Statut",
        render: (r) =>
          badge(
            r.status === "Publiée" ? "Payée" : r.status === "Brouillon" ? "En attente" : "Annulée",
          ),
      },
      {
        key: "url",
        label: "Lien",
        render: (r) =>
          r.url ? (
            <a
              href={String(r.url)}
              target="_blank"
              rel="noreferrer"
              className="text-primary underline"
            >
              Voir
            </a>
          ) : (
            "—"
          ),
      },
    ],
  },
  "/prospects": {
    table: "auto_leads",
    pole: "Ventes & Facturation",
    title: "Prospects acheteurs",
    addLabel: "Nouveau prospect",
    description:
      "Ce que chaque client recherche (marque, modèle, budget, kilométrage, année) : LENK OS lui propose seul les véhicules de votre stock qui correspondent.",
    needs: ["auto_vehicles"],
    kpis: ({ rows, refs }) => {
      const active = rows.filter((r) => !["Commande", "Perdu"].includes(String(r.status)));
      const t = today();
      return [
        { label: "Prospects actifs", value: String(active.length) },
        {
          label: "Avec un véhicule correspondant",
          value: String(
            active.filter((r) => matchLead(r, refs.auto_vehicles ?? []).length > 0).length,
          ),
          tone: "success",
        },
        {
          label: "Relances en retard",
          value: String(
            active.filter((r) => r.next_action_on && String(r.next_action_on) < t).length,
          ),
          tone: "danger",
        },
        { label: "Commandes", value: String(rows.filter((r) => r.status === "Commande").length) },
      ];
    },
    cols: (ctx) => [
      {
        key: "name",
        label: "Prospect",
        render: (r) => (
          <div>
            <strong>{txt(r.name)}</strong>
            <div className="text-xs text-muted-foreground">
              {[r.phone, r.email].filter(Boolean).join(" · ") || "—"}
            </div>
          </div>
        ),
      },
      {
        key: "wanted",
        label: "Recherche",
        render: (r) =>
          [r.wanted_make, r.wanted_model, r.energy, r.gearbox].filter(Boolean).join(" · ") || "—",
      },
      {
        key: "budget",
        label: "Budget max",
        align: "right",
        render: (r) => (r.budget_max ? eur(num(r.budget_max)) : "—"),
      },
      {
        key: "match",
        label: "Véhicules en stock",
        render: (r) => {
          const m = matchLead(r, ctx.refs.auto_vehicles ?? []);
          return m.length ? (
            <span className="text-success">
              {m
                .slice(0, 3)
                .map((v) => `${String(v.ref)} (${eur(num(v.asking_price))})`)
                .join(", ")}
              {m.length > 3 ? ` +${m.length - 3}` : ""}
            </span>
          ) : (
            "—"
          );
        },
      },
      {
        key: "next",
        label: "Relance",
        render: (r) => (
          <span
            className={
              r.next_action_on && String(r.next_action_on) < today()
                ? "font-semibold text-destructive"
                : ""
            }
          >
            {aday(r.next_action_on)}
          </span>
        ),
      },
      {
        key: "status",
        label: "Statut",
        render: (r) =>
          badge(
            r.status === "Commande"
              ? "Payée"
              : r.status === "Perdu"
                ? "Annulée"
                : r.status === "Nouveau"
                  ? "En attente"
                  : r.status,
          ),
      },
    ],
  },
  "/gestion-parc": {
    table: "auto_fleet",
    pole: "Gestion de parc & Mandats",
    title: "Gestion de parc",
    addLabel: "Nouveau véhicule suivi",
    description:
      "Véhicules que vous suivez pour le compte de vos clients (entreprises, flottes) : contrat, conducteur, entretien, contrôle technique, assurance et honoraires de gestion. Les échéances à 30 jours sont signalées.",
    kpis: ({ rows }) => {
      const active = rows.filter((r) => r.status === "Actif" || r.status === "À renouveler");
      return [
        { label: "Véhicules suivis", value: String(active.length) },
        {
          label: "Clients",
          value: String(
            new Set(active.map((r) => String(r.client_name || r.client_id || ""))).size,
          ),
        },
        {
          label: "Échéances sous 30 jours",
          value: String(active.filter((r) => fleetDue(r).length > 0).length),
          tone: "warning",
        },
        {
          label: "Honoraires mensuels",
          value: eur(active.reduce((s, r) => s + num(r.monthly_fee), 0)),
          tone: "success",
        },
      ];
    },
    cols: () => [
      { key: "client", label: "Client", render: (r) => txt(r.client_name) },
      {
        key: "car",
        label: "Véhicule",
        render: (r) => `${[r.make, r.model].filter(Boolean).join(" ")} · ${txt(r.plate)}`,
      },
      { key: "driver", label: "Conducteur", render: (r) => txt(r.driver) },
      {
        key: "contract",
        label: "Contrat",
        render: (r) =>
          `${txt(r.contract)}${r.contract_ends_on ? ` → ${aday(r.contract_ends_on)}` : ""}`,
      },
      {
        key: "km",
        label: "Km",
        align: "right",
        render: (r) => (r.mileage ? num(r.mileage).toLocaleString("fr-FR") : "—"),
      },
      {
        key: "due",
        label: "Échéances",
        render: (r) => {
          const d = fleetDue(r);
          return d.length ? <span className="text-warning">{d.join(", ")}</span> : "—";
        },
      },
      {
        key: "fee",
        label: "Honoraires / mois",
        align: "right",
        render: (r) => (r.monthly_fee ? eur(num(r.monthly_fee)) : "—"),
      },
      {
        key: "status",
        label: "Statut",
        render: (r) =>
          badge(
            r.status === "Actif" ? "Active" : r.status === "À renouveler" ? "À faire" : r.status,
          ),
      },
    ],
  },
  "/mandats": {
    table: "auto_mandates",
    pole: "Gestion de parc & Mandats",
    title: "Mandats & accompagnement",
    addLabel: "Nouveau mandat",
    description:
      "Activité de mandataire : recherche, vente, import ou accompagnement à l'achat pour le compte d'un client, avec honoraires (forfait ou pourcentage), acompte et véhicule trouvé.",
    needs: ["auto_vehicles", "auto_parties"],
    kpis: ({ rows }) => {
      const open = rows.filter((r) => ["En cours", "Véhicule trouvé"].includes(String(r.status)));
      return [
        { label: "Mandats en cours", value: String(open.length) },
        {
          label: "Honoraires attendus",
          value: eur(open.reduce((s, r) => s + feeAmount(r.fee_mode, r.fee_value, r.budget), 0)),
          tone: "success",
        },
        { label: "Acomptes reçus", value: eur(open.reduce((s, r) => s + num(r.deposit), 0)) },
        { label: "Livrés", value: String(rows.filter((r) => r.status === "Livré").length) },
      ];
    },
    cols: (ctx) => [
      {
        key: "ref",
        label: "N°",
        render: (r) => <span className="font-mono text-xs">{txt(r.ref)}</span>,
      },
      { key: "kind", label: "Type", render: (r) => txt(r.kind) },
      { key: "client", label: "Client", render: (r) => txt(r.client_name) },
      {
        key: "wanted",
        label: "Véhicule",
        render: (r) =>
          r.vehicle_id ? (
            vehicleLabel(carOf(ctx, r.vehicle_id))
          ) : (
            <span className="line-clamp-2 max-w-xs">{txt(r.vehicle_wanted)}</span>
          ),
      },
      {
        key: "budget",
        label: "Budget",
        align: "right",
        render: (r) => (r.budget ? eur(num(r.budget)) : "—"),
      },
      {
        key: "fee",
        label: "Honoraires",
        align: "right",
        render: (r) =>
          `${eur(feeAmount(r.fee_mode, r.fee_value, r.budget))}${r.fee_mode === "Pourcentage" ? ` (${num(r.fee_value)} %)` : ""}`,
      },
      { key: "dates", label: "Mandat", render: (r) => `${aday(r.signed_on)} → ${aday(r.ends_on)}` },
      {
        key: "status",
        label: "Statut",
        render: (r) =>
          badge(
            r.status === "Livré" ? "Payée" : r.status === "Véhicule trouvé" ? "Validée" : r.status,
          ),
      },
    ],
  },
};

function formValue(f: AutoField, row: AutoRow | null): string {
  const v = acell(row, f.key);
  if (v === null || v === undefined) {
    if (
      !row &&
      f.kind === "date" &&
      ["entry_date", "done_on", "sold_on", "starts_on"].includes(f.key)
    )
      return today();
    if (!row && f.required && f.kind === "select") {
      if (f.key === "status")
        return f.options?.includes("En stock - Dispo")
          ? "En stock - Dispo"
          : (f.options?.[0] ?? "");
      return f.options?.[0] ?? "";
    }
    return "";
  }
  if (f.kind === "percent") return String(Math.round(num(v) * 10000) / 100);
  return String(v);
}

function FieldInput({ f, row, refs }: { f: AutoField; row: AutoRow | null; refs: AutoRefs }) {
  const id = `auto-${f.key}`;
  const common = {
    id,
    name: f.key,
    defaultValue: formValue(f, row),
    required: Boolean(f.required) && f.kind !== "bool",
  };
  let input: ReactNode;
  if (f.kind === "textarea") input = <Textarea {...common} rows={3} />;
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
            {f.ref!.table === "auto_vehicles"
              ? vehicleLabel(r)
              : `${txt(acell(r, f.ref!.label))}${r.relation ? ` · ${String(r.relation)}` : ""}`}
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
        defaultChecked={row ? acell(row, f.key) === true : false}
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
        maxLength={f.key === "vin" ? 17 : undefined}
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

export function useAutoRefs(companyId: string, tables: readonly AutoTable[]) {
  const list = useServerFn(listAuto);
  return useQuery({
    queryKey: ["auto-refs", companyId, ...tables],
    queryFn: async () =>
      Object.fromEntries(
        await Promise.all(
          tables.map(async (t) => [t, await list({ data: { table: t, companyId } })] as const),
        ),
      ) as AutoRefs,
    enabled: tables.length > 0,
  });
}

export function AutoModule({ company, path }: { company: Company; path: string }) {
  const def = AUTO_MODULES[path]!;
  const title =
    autoProfile((company as { trade_keys?: string[] | null }).trade_keys ?? null).rename[path] ??
    def.title;
  const list = useServerFn(listAuto),
    save = useServerFn(saveAuto),
    remove = useServerFn(deleteAuto),
    readSettings = useServerFn(getAutoSettings),
    writeListing = useServerFn(draftListing);
  const [working, setWorking] = useState("");
  async function salePdf(r: AutoRow, kind: "commande" | "facture") {
    setWorking(`${kind}-${r.id}`);
    setError("");
    try {
      const [{ buildAutoSalePdf }, settings] = await Promise.all([
        import("@/lib/auto-pdf"),
        readSettings({ data: { companyId: company.id } }),
      ]);
      const bytes = await buildAutoSalePdf({
        kind,
        company,
        settings,
        sale: r,
        vehicle: ctx.refs.auto_vehicles?.find((v) => v.id === r.vehicle_id),
        buyer: ctx.refs.auto_parties?.find((p) => p.id === r.buyer_id),
      });
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${kind === "facture" ? "Facture" : "Bon-de-commande"}-${String(r.ref || "VO")}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "PDF impossible");
    } finally {
      setWorking("");
    }
  }
  async function aiListing(r: AutoRow) {
    setWorking(`ai-${r.id}`);
    setError("");
    try {
      await writeListing({ data: { companyId: company.id, listingId: r.id } });
      await refresh();
      setNotice("Titre et description rédigés par l'IA : relisez-les (crayon) avant de publier.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Rédaction impossible");
    } finally {
      setWorking("");
    }
  }
  const qc = useQueryClient();
  const main = useQuery({
    queryKey: ["auto", company.id, def.table],
    queryFn: () => list({ data: { table: def.table, companyId: company.id } }),
  });
  const extra = useAutoRefs(company.id, def.needs ?? []);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<AutoRow | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sheetFor, setSheetFor] = useState<AutoRow | null>(null);
  const all = useMemo(() => main.data ?? [], [main.data]);
  const ctx: Ctx = { rows: all, refs: { ...(extra.data ?? {}), [def.table]: all } };
  const rows = useMemo(() => {
    const base = def.filter ? all.filter(def.filter) : all;
    const q = search.trim().toLowerCase();
    return q
      ? base.filter((r) =>
          Object.values(r).some((v) =>
            String(v ?? "")
              .toLowerCase()
              .includes(q),
          ),
        )
      : base;
  }, [all, search, def]);
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["auto", company.id] }),
      qc.invalidateQueries({ queryKey: ["auto-refs", company.id] }),
    ]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      values: Record<string, unknown> = {};
    for (const f of AUTO_FIELDS[def.table])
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
        def.table === "auto_vehicles"
          ? `Enregistré : ${txt(row.ref)} au livre de police${editing ? "" : " (déclaration d'achat ajoutée aux démarches SIV)"}.`
          : def.table === "auto_sales"
            ? `Enregistré : ${txt(row.ref)} · total ${eur(num(row.total_ttc))}. Le livre de police est à jour.`
            : "Enregistré.",
      );
      setEditing(undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  }
  async function del(r: AutoRow) {
    if (!window.confirm("Supprimer cette ligne ? Cette action est définitive.")) return;
    try {
      await remove({ data: { table: def.table, companyId: company.id, id: r.id } });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Suppression impossible");
    }
  }
  const actionCol: Col<AutoRow> = {
    key: "_a",
    label: "",
    render: (r) => (
      <div className="flex items-center gap-1">
        {def.table === "auto_sales" && (
          <>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Bon de commande PDF"
              title="Bon de commande (PDF)"
              disabled={working !== ""}
              onClick={() => void salePdf(r, "commande")}
            >
              <FileDown />
            </Button>
            {r.op_type !== "Bon de commande" && (
              <Button
                size="sm"
                variant="ghost"
                aria-label="Facture PDF"
                title="Facture de vente VO (PDF)"
                disabled={working !== ""}
                onClick={() => void salePdf(r, "facture")}
              >
                <Receipt />
              </Button>
            )}
          </>
        )}
        {def.table === "auto_listings" && (
          <Button
            size="sm"
            variant="ghost"
            aria-label="Rédiger avec l'IA"
            title="Rédiger le titre et la description avec l'IA"
            disabled={working !== ""}
            onClick={() => void aiListing(r)}
          >
            <Sparkles className={working === `ai-${r.id}` ? "animate-pulse" : ""} />
          </Button>
        )}
        {def.table === "auto_siv" && (
          <Button
            size="sm"
            variant="ghost"
            aria-label="Préparer la démarche"
            title="Préparer la démarche (fiche prête à transmettre)"
            onClick={() => setSheetFor(r)}
          >
            <FileText />
          </Button>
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
          <div className="flex flex-wrap items-start gap-2">
            {def.table === "auto_vehicles" && (
              <AutoVoiceVehicle
                companyId={company.id}
                onDraft={(row, info) => {
                  setError("");
                  setNotice(info);
                  setEditing(row);
                }}
              />
            )}
            <Button
              onClick={() => {
                setError("");
                setEditing(def.defaults ? ({ ...def.defaults } as unknown as AutoRow) : null);
              }}
            >
              <Plus /> {def.addLabel}
            </Button>
          </div>
        }
      />
      {def.notice}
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
              placeholder="Immat., VIN, nom…"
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
              {editing?.id
                ? `Modifier ${txt(editing.ref ?? editing.name ?? "")}`
                : editing && !def.defaults
                  ? "Véhicule dicté : relisez avant d'enregistrer"
                  : def.addLabel}
            </DialogTitle>
            <DialogDescription>
              {editing && !editing.id && notice
                ? notice
                : def.table === "auto_vehicles"
                  ? "Le N° de police est attribué seul. Coût de revient et marges sont calculés depuis l'atelier et la vente."
                  : def.table === "auto_sales"
                    ? "Le total (véhicule + frais SIV) est calculé à l'enregistrement ; le livre de police est mis à jour."
                    : "Les champs marqués * sont obligatoires."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {AUTO_FIELDS[def.table].map((f) => (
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
      {sheetFor && (
        <SivSheetDialog
          row={sheetFor}
          refs={ctx.refs}
          tradeName={company.name}
          onClose={() => setSheetFor(null)}
          onTransmitted={async () => {
            const values: Record<string, unknown> = {};
            for (const f of AUTO_FIELDS.auto_siv) values[f.key] = acell(sheetFor, f.key) ?? "";
            values["status"] = "En cours";
            await save({
              data: { table: "auto_siv", companyId: company.id, id: sheetFor.id, values },
            });
            await refresh();
            setSheetFor(null);
            setNotice(
              "Démarche marquée « En cours ». Indiquez la date et le n° de dossier une fois validée.",
            );
          }}
        />
      )}
    </>
  );
}

/** Fiche « prête à transmettre » d'une démarche SIV : à recopier sur le portail ANTS, ou à envoyer plus tard à un prestataire partenaire. */
function SivSheetDialog({
  row,
  refs,
  tradeName,
  onClose,
  onTransmitted,
}: {
  row: AutoRow;
  refs: AutoRefs;
  tradeName: string;
  onClose: () => void;
  onTransmitted: () => Promise<void>;
}) {
  const vehicle = refs.auto_vehicles?.find((v) => v.id === row.vehicle_id);
  const sheet = sivSheet(row, vehicle, refs.auto_parties ?? [], tradeName);
  const [copied, setCopied] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const text = sheet.rows.map(([k, v]) => `${k} : ${v}`).join("\n");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{sheet.demarche}</DialogTitle>
          <DialogDescription>
            Fiche prête à transmettre
            {sheet.echeance ? ` · échéance le ${aday(sheet.echeance)}` : ""}. Recopiez-la sur votre
            espace professionnel ANTS (habilitation SIV requise), ou transmettez-la au prestataire
            SIV dès qu'il sera branché.
          </DialogDescription>
        </DialogHeader>
        {sheet.missing.length > 0 && (
          <p role="alert" className="rounded-md bg-warning-soft p-3 text-sm">
            À compléter avant de transmettre : {sheet.missing.join(", ")}. Corrigez la fiche du
            véhicule ou du tiers.
          </p>
        )}
        <dl className="divide-y rounded-md border text-sm">
          {sheet.rows.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 px-3 py-2">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="font-medium break-words">{v}</dd>
            </div>
          ))}
        </dl>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              void navigator.clipboard?.writeText(text);
              setCopied(true);
            }}
          >
            <ClipboardCopy /> {copied ? "Fiche copiée ✓" : "Copier la fiche"}
          </Button>
          <Button variant="outline" asChild>
            <a href={ANTS_PRO_URL} target="_blank" rel="noreferrer">
              <ExternalLink /> Ouvrir le portail ANTS
            </a>
          </Button>
          {row.status === "À faire" && (
            <Button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await onTransmitted();
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Mise à jour impossible");
                  setBusy(false);
                }
              }}
            >
              {busy ? "Enregistrement…" : "J'ai transmis la démarche"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
