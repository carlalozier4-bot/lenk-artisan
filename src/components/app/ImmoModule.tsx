import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, Plus, Receipt, Search, Trash2 } from "lucide-react";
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
import { DiagnosticImport, DiagnosticPdfButton, ToolStatusBadge } from "./ImmoAiTools";
import { InspectionDictation } from "./InspectionDictation";
import { TripsIk } from "./TripsIk";
import { VisitSlipPdfButton } from "./ImmoVisitPdf";
import { MonthCalendar } from "./MonthCalendar";
import { ImmoImport } from "./ImmoImport";
import { listImmo, saveImmo, deleteImmo, createFeeInvoice } from "@/lib/immo.functions";
import { Link } from "@tanstack/react-router";
import { listBusiness } from "@/lib/btp.functions";
import {
  ACTIVE_MANDATE_STATUSES,
  FIELDS,
  PIPELINE_STAGES,
  cell,
  type Field,
  type ImmoTable,
  type Row,
} from "@/lib/immo";
import { eur } from "@/lib/fmt";
import { callStatus, dueDate, tenantFeeCaps, type Zone } from "@/lib/immo-rental";
import {
  InspectionActions,
  InspectionTemplateHeader,
  LeaseActions,
  PropertyOwnerActions,
  PayoutActions,
  PayoutsHeader,
  RentCallActions,
  TenantRentSummary,
  RentCallsHeader,
  type RentalCtx,
} from "./ImmoRental";
import type { Company } from "@/types/btp";

const num = (v: unknown) => Number(v ?? 0) || 0;
const pct = (v: unknown) =>
  v === null || v === undefined || v === ""
    ? "—"
    : `${(num(v) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;
const day = (v: unknown) =>
  v
    ? new Date(String(v).length <= 10 ? `${v}T00:00:00` : String(v)).toLocaleDateString("fr-FR")
    : "—";
const dayTime = (v: unknown) =>
  v ? new Date(String(v)).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—";
const txt = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));

type Ctx = {
  rows: Row[];
  refs: Partial<Record<ImmoTable, Row[]>>;
  employees?: { id: string; name: string }[];
};
type ModuleDef = {
  table: ImmoTable;
  pole: string;
  title: string;
  description: string;
  addLabel?: string;
  /** Tables chargées en plus (listes déroulantes, calculs). */
  needs?: ImmoTable[];
  cols: (ctx: Ctx) => Col<Row>[];
  kpis?: (
    ctx: Ctx,
  ) => { label: string; value: string; tone?: "success" | "warning" | "danger" | "info" }[];
  readOnlyDelete?: boolean;
  notice?: ReactNode;
  /** Boutons propres au module, avant « Modifier » (encaisser, quittance, signer…). */
  rowActions?: (a: { row: Row; rctx: RentalCtx }) => ReactNode;
  header?: (a: { rctx: RentalCtx; rows: Row[] }) => ReactNode;
  /** Bandeau en tête du formulaire (ex. dictée vocale qui remplit les champs). */
  formHeader?: (a: { companyId: string; form: HTMLFormElement | null }) => ReactNode;
  /** Permet de supprimer une ligne même si le module n'a pas de formulaire. */
  deletable?: boolean;
  sort?: (a: Row, b: Row) => number;
};

const label = (ctx: Ctx, table: ImmoTable, id: unknown, key: string) =>
  txt(
    cell(
      ctx.refs[table]?.find((r) => r.id === id),
      key,
    ),
  );
const stageName = (s: unknown) => PIPELINE_STAGES[num(s) - 1] ?? "—";

export const IMMO_MODULES: Record<string, ModuleDef> = {
  "/mandats": {
    table: "immo_mandates",
    pole: "Mandats & Transactions",
    title: "Mandats & biens immobiliers",
    addLabel: "Nouveau mandat",
    description:
      "Portefeuille de mandats : prix net vendeur, honoraires TTC et prix FAI calculés automatiquement. Chaque nouveau mandat est inscrit au registre loi Hoguet.",
    needs: ["immo_negotiators"],
    kpis: ({ rows }) => {
      const active = rows.filter((r) => ACTIVE_MANDATE_STATUSES.includes(String(r.status)));
      const excl = rows.filter((r) => String(r.mandate_type).includes("Exclusif")).length;
      return [
        { label: "Mandats en portefeuille", value: String(active.length) },
        {
          label: "Valeur du stock FAI",
          value: eur(active.reduce((s, r) => s + num(r.price_fai), 0)),
        },
        {
          label: "Honoraires TTC potentiels",
          value: eur(active.reduce((s, r) => s + num(r.fee_ttc), 0)),
          tone: "success",
        },
        {
          label: "Taux d'exclusivité",
          value: rows.length ? `${Math.round((excl / rows.length) * 100)} %` : "—",
          tone: "info",
        },
      ];
    },
    cols: (ctx) => [
      {
        key: "ref",
        label: "N° mandat",
        render: (r) => <span className="font-medium">{txt(r.ref)}</span>,
      },
      { key: "type", label: "Type", render: (r) => txt(r.mandate_type) },
      {
        key: "bien",
        label: "Bien",
        render: (r) => [r.property_type, r.city].filter(Boolean).join(" · ") || "—",
      },
      {
        key: "surf",
        label: "Surface",
        align: "right",
        render: (r) => (r.surface ? `${num(r.surface)} m²` : "—"),
      },
      {
        key: "neg",
        label: "Négociateur",
        render: (r) => label(ctx, "immo_negotiators", r.negotiator_id, "name"),
      },
      { key: "vend", label: "Vendeur", render: (r) => txt(r.seller_name) },
      { key: "net", label: "Net vendeur", align: "right", render: (r) => eur(num(r.net_price)) },
      { key: "hon", label: "Honoraires TTC", align: "right", render: (r) => eur(num(r.fee_ttc)) },
      {
        key: "fai",
        label: "Prix FAI",
        align: "right",
        render: (r) => <strong>{eur(num(r.price_fai))}</strong>,
      },
      { key: "dpe", label: "DPE", render: (r) => txt(r.dpe_class) },
      {
        key: "st",
        label: "Statut",
        render: (r) => (
          <Status tone={ACTIVE_MANDATE_STATUSES.includes(String(r.status)) ? "info" : "neutral"}>
            {txt(r.status)}
          </Status>
        ),
      },
      { key: "ech", label: "Échéance", render: (r) => day(r.expires_on) },
    ],
  },
  "/pipeline": {
    table: "immo_opportunities",
    pole: "Pipeline & Ventes",
    title: "Pipeline & opportunités",
    addLabel: "Nouvelle opportunité",
    description:
      "Suivi des acquéreurs en 5 étapes, de la prospection au SAV. Le CA pondéré = honoraires estimés × probabilité.",
    needs: ["immo_mandates", "immo_negotiators"],
    kpis: ({ rows }) => {
      const open = rows.filter((r) => r.status === "En cours");
      const won = rows.filter((r) => r.status === "Gagné / Conclu").length;
      return [
        { label: "Affaires en cours", value: String(open.length) },
        {
          label: "Volume FAI en cours",
          value: eur(open.reduce((s, r) => s + num(r.value_fai), 0)),
        },
        {
          label: "CA pondéré",
          value: eur(open.reduce((s, r) => s + num(r.weighted_fee), 0)),
          tone: "success",
        },
        {
          label: "Taux de conversion",
          value: rows.length ? `${Math.round((won / rows.length) * 100)} %` : "—",
          tone: "info",
        },
      ];
    },
    cols: (ctx) => [
      { key: "ref", label: "ID", render: (r) => <span className="font-medium">{txt(r.ref)}</span> },
      { key: "pr", label: "Acquéreur / prospect", render: (r) => txt(r.prospect_name) },
      {
        key: "bien",
        label: "Bien ciblé",
        render: (r) => label(ctx, "immo_mandates", r.mandate_id, "ref"),
      },
      {
        key: "neg",
        label: "Négociateur",
        render: (r) => label(ctx, "immo_negotiators", r.negotiator_id, "name"),
      },
      {
        key: "et",
        label: "Étape",
        render: (r) => <Status tone="info">{stageName(r.stage)}</Status>,
      },
      { key: "p", label: "Probabilité", align: "right", render: (r) => pct(r.probability) },
      { key: "fai", label: "Valeur FAI", align: "right", render: (r) => eur(num(r.value_fai)) },
      {
        key: "hon",
        label: "Honoraires estimés",
        align: "right",
        render: (r) => eur(num(r.estimated_fee)),
      },
      {
        key: "w",
        label: "CA pondéré",
        align: "right",
        render: (r) => <strong>{eur(num(r.weighted_fee))}</strong>,
      },
      { key: "src", label: "Source", render: (r) => txt(r.source) },
      { key: "next", label: "Prochaine action", render: (r) => txt(r.next_action) },
      {
        key: "st",
        label: "Statut",
        render: (r) => (
          <Status
            tone={
              r.status === "Gagné / Conclu"
                ? "success"
                : r.status === "En cours"
                  ? "info"
                  : "neutral"
            }
          >
            {txt(r.status)}
          </Status>
        ),
      },
    ],
  },
  "/agenda": {
    table: "immo_appointments",
    pole: "Pipeline & Ventes",
    title: "Agenda des visites & clôtures",
    addLabel: "Nouveau rendez-vous",
    description: "Visites, offres, compromis, actes authentiques et remises de clés.",
    header: ({ rows }) => <MonthCalendar rows={rows} />,
    needs: ["immo_mandates", "immo_negotiators"],
    kpis: ({ rows }) => {
      const now = Date.now();
      return [
        {
          label: "Rendez-vous à venir",
          value: String(
            rows.filter(
              (r) => new Date(String(r.starts_at)).getTime() >= now && r.status !== "Annulé",
            ).length,
          ),
        },
        {
          label: "Confirmés",
          value: String(rows.filter((r) => r.status === "Confirmé").length),
          tone: "info",
        },
        {
          label: "Réalisés",
          value: String(rows.filter((r) => r.status === "Réalisé").length),
          tone: "success",
        },
        {
          label: "Signatures prévues",
          value: String(
            rows.filter((r) => String(r.kind).startsWith("Signature") && r.status !== "Annulé")
              .length,
          ),
        },
      ];
    },
    cols: (ctx) => [
      {
        key: "d",
        label: "Date & heure",
        render: (r) => <span className="font-medium">{dayTime(r.starts_at)}</span>,
      },
      { key: "k", label: "Type", render: (r) => txt(r.kind) },
      {
        key: "m",
        label: "Mandat",
        render: (r) => label(ctx, "immo_mandates", r.mandate_id, "ref"),
      },
      {
        key: "n",
        label: "Négociateur",
        render: (r) => label(ctx, "immo_negotiators", r.negotiator_id, "name"),
      },
      { key: "p", label: "Parties", render: (r) => txt(r.parties) },
      { key: "t", label: "Téléphone", render: (r) => txt(r.phone) },
      { key: "l", label: "Lieu", render: (r) => txt(r.place) },
      {
        key: "s",
        label: "Statut",
        render: (r) => (
          <Status
            tone={r.status === "Réalisé" ? "success" : r.status === "Annulé" ? "neutral" : "info"}
          >
            {txt(r.status)}
          </Status>
        ),
      },
    ],
  },
  "/transactions": {
    table: "immo_transactions",
    pole: "Mandats & Transactions",
    title: "Transactions & honoraires",
    addLabel: "Nouvelle transaction",
    description:
      "Honoraires TTC = montant × taux du barème. HT, TVA, commission du négociateur et part agence sont calculés automatiquement.",
    needs: ["immo_mandates", "immo_negotiators"],
    kpis: ({ rows }) => {
      const ok = rows.filter((r) => r.status !== "Annulée");
      const ht = ok.reduce((s, r) => s + num(r.fee_ht), 0),
        com = ok.reduce((s, r) => s + num(r.commission_ht), 0);
      return [
        { label: "Honoraires HT", value: eur(ht), tone: "success" },
        { label: "Honoraires TTC", value: eur(ok.reduce((s, r) => s + num(r.fee_ttc), 0)) },
        { label: "Commissions négociateurs HT", value: eur(com) },
        { label: "Part nette agence HT", value: eur(ht - com), tone: "info" },
      ];
    },
    cols: (ctx) => [
      { key: "ref", label: "N°", render: (r) => <span className="font-medium">{txt(r.ref)}</span> },
      { key: "d", label: "Date acte", render: (r) => day(r.act_date) },
      {
        key: "m",
        label: "Mandat",
        render: (r) => label(ctx, "immo_mandates", r.mandate_id, "ref"),
      },
      { key: "op", label: "Opération", render: (r) => txt(r.operation) },
      { key: "a", label: "Acquéreur", render: (r) => txt(r.buyer_name) },
      { key: "v", label: "Vendeur", render: (r) => txt(r.seller_name) },
      { key: "mt", label: "Montant", align: "right", render: (r) => eur(num(r.amount)) },
      { key: "tx", label: "Taux TTC", align: "right", render: (r) => pct(r.fee_rate_ttc) },
      { key: "ht", label: "Honoraires HT", align: "right", render: (r) => eur(num(r.fee_ht)) },
      {
        key: "ttc",
        label: "Honoraires TTC",
        align: "right",
        render: (r) => <strong>{eur(num(r.fee_ttc))}</strong>,
      },
      {
        key: "neg",
        label: "Négociateur",
        render: (r) => label(ctx, "immo_negotiators", r.negotiator_id, "name"),
      },
      {
        key: "com",
        label: "Commission HT",
        align: "right",
        render: (r) => eur(num(r.commission_ht)),
      },
      {
        key: "net",
        label: "Part agence HT",
        align: "right",
        render: (r) => eur(num(r.fee_ht) - num(r.commission_ht)),
      },
      { key: "no", label: "Notaire", render: (r) => txt(r.notary) },
      {
        key: "s",
        label: "Statut",
        render: (r) => (
          <Status
            tone={
              r.status === "Encaissé Notaire" || r.status === "Facturé"
                ? "success"
                : r.status === "Annulée"
                  ? "neutral"
                  : "warning"
            }
          >
            {txt(r.status)}
          </Status>
        ),
      },
    ],
  },
  "/partenaires": {
    table: "immo_partners",
    pole: "Conformité & Partenaires",
    title: "Partenaires & notaires",
    addLabel: "Nouveau partenaire",
    description:
      "Notaires, diagnostiqueurs, courtiers, banques, géomètres et prestataires de l'agence.",
    kpis: ({ rows }) => [
      { label: "Partenaires", value: String(rows.length) },
      {
        label: "Études notariales",
        value: String(rows.filter((r) => r.category === "Étude Notariale").length),
      },
      {
        label: "Diagnostics & énergie",
        value: String(
          rows.filter(
            (r) =>
              String(r.category).includes("Diagnost") || String(r.category).includes("Énergie"),
          ).length,
        ),
      },
      {
        label: "Financement",
        value: String(
          rows.filter(
            (r) =>
              String(r.category).includes("Courtier") || String(r.category).includes("Bancaire"),
          ).length,
        ),
      },
    ],
    cols: () => [
      { key: "ref", label: "Réf.", render: (r) => txt(r.ref) },
      { key: "c", label: "Catégorie", render: (r) => txt(r.category) },
      {
        key: "n",
        label: "Cabinet",
        render: (r) => <span className="font-medium">{txt(r.company_name)}</span>,
      },
      { key: "i", label: "Interlocuteur", render: (r) => txt(r.contact_name) },
      { key: "z", label: "Secteur", render: (r) => txt(r.area) },
      { key: "t", label: "Téléphone", render: (r) => txt(r.phone) },
      { key: "e", label: "Email", render: (r) => txt(r.email) },
      { key: "d", label: "Délai", render: (r) => txt(r.usual_delay) },
      {
        key: "s",
        label: "Statut",
        render: (r) => (
          <Status tone={r.status === "Partenaire Agréé" ? "success" : "neutral"}>
            {txt(r.status)}
          </Status>
        ),
      },
    ],
  },
  "/diagnostics": {
    table: "immo_diagnostics",
    pole: "Conformité & Partenaires",
    title: "Diagnostics & conformité (DDT)",
    addLabel: "Nouveau dossier DDT",
    description:
      "Dossier de diagnostic technique de chaque bien : DPE, audit énergétique, amiante, plomb, électricité, gaz, termites, ERP et surface Carrez.",
    needs: ["immo_mandates"],
    header: ({ rctx }) => (
      <>
        <ToolStatusBadge companyId={rctx.company.id} tool="diagnostics" />
        <DiagnosticImport companyId={rctx.company.id} mandates={rctx.refs["immo_mandates"] ?? []} />
      </>
    ),
    rowActions: ({ row, rctx }) => <DiagnosticPdfButton companyId={rctx.company.id} row={row} />,
    kpis: ({ rows }) => [
      { label: "Dossiers DDT", value: String(rows.length) },
      {
        label: "Conformes",
        value: String(rows.filter((r) => r.status === "DDT Complet & Conforme").length),
        tone: "success",
      },
      {
        label: "Passoires (F/G)",
        value: String(rows.filter((r) => r.dpe_class === "F" || r.dpe_class === "G").length),
        tone: "warning",
      },
      {
        label: "À compléter ou en anomalie",
        value: String(rows.filter((r) => r.status !== "DDT Complet & Conforme").length),
        tone: "danger",
      },
    ],
    cols: (ctx) => [
      { key: "ref", label: "Réf.", render: (r) => txt(r.ref) },
      {
        key: "m",
        label: "Mandat",
        render: (r) => label(ctx, "immo_mandates", r.mandate_id, "ref"),
      },
      { key: "dg", label: "Diagnostiqueur", render: (r) => txt(r.diagnostician) },
      { key: "d", label: "Date", render: (r) => day(r.done_on) },
      {
        key: "dpe",
        label: "DPE",
        render: (r) => (
          <Status tone={r.dpe_class === "F" || r.dpe_class === "G" ? "warning" : "neutral"}>
            {txt(r.dpe_class)}
          </Status>
        ),
      },
      { key: "kwh", label: "kWh/m²", align: "right", render: (r) => txt(r.consumption_kwh) },
      { key: "au", label: "Audit énergétique", render: (r) => txt(r.energy_audit) },
      { key: "am", label: "Amiante & plomb", render: (r) => txt(r.asbestos_lead) },
      { key: "el", label: "Élec & gaz", render: (r) => txt(r.elec_gas) },
      { key: "te", label: "Termites & ERP", render: (r) => txt(r.termites_erp) },
      {
        key: "ca",
        label: "Carrez",
        align: "right",
        render: (r) => (r.carrez_surface ? `${num(r.carrez_surface)} m²` : "—"),
      },
      {
        key: "s",
        label: "Statut",
        render: (r) => (
          <Status tone={r.status === "DDT Complet & Conforme" ? "success" : "warning"}>
            {txt(r.status)}
          </Status>
        ),
      },
    ],
  },
  "/registre-hoguet": {
    table: "immo_hoguet_register",
    pole: "Conformité & Partenaires",
    title: "Registre des mandats (loi Hoguet)",
    addLabel: "Inscription manuelle",
    description:
      "Registre spécial des mandats (art. 72 du décret 72-678). Numérotation continue, sans rature : une inscription ne peut être ni modifiée ni supprimée. Seule la suite donnée peut être ajoutée, une fois.",
    readOnlyDelete: true,
    notice: (
      <p className="mb-4 rounded-md border border-amber/40 bg-accent p-3 text-sm">
        Les mandats créés dans « Mandats & biens » sont inscrits ici automatiquement. N'utilisez
        l'inscription manuelle que pour un mandat signé hors du logiciel.
      </p>
    ),
    kpis: ({ rows }) => [
      { label: "Inscriptions", value: String(rows.length) },
      {
        label: "Honoraires TTC inscrits",
        value: eur(rows.reduce((s, r) => s + num(r.fee_ttc), 0)),
      },
      {
        label: "Avec suite donnée",
        value: String(rows.filter((r) => r.outcome).length),
        tone: "success",
      },
      {
        label: "Sans maniement de fonds",
        value: String(rows.filter((r) => String(r.funds_handling).startsWith("Sans")).length),
        tone: "info",
      },
    ],
    cols: () => [
      {
        key: "no",
        label: "N° d'ordre",
        render: (r) => <span className="font-medium">{String(r.order_no).padStart(4, "0")}</span>,
      },
      { key: "d", label: "Inscription", render: (r) => day(r.registered_on) },
      { key: "t", label: "Type de mandat", render: (r) => txt(r.mandate_type) },
      { key: "b", label: "Bien", render: (r) => txt(r.property_desc) },
      { key: "o", label: "Mandant", render: (r) => txt(r.owner_name) },
      { key: "a", label: "Adresse", render: (r) => txt(r.property_address) },
      { key: "p", label: "Prix net", align: "right", render: (r) => eur(num(r.net_price)) },
      { key: "h", label: "Honoraires TTC", align: "right", render: (r) => eur(num(r.fee_ttc)) },
      { key: "n", label: "Négociateur", render: (r) => txt(r.negotiator_label) },
      { key: "f", label: "Fonds", render: (r) => txt(r.funds_handling) },
      { key: "e", label: "Échéance", render: (r) => day(r.expires_on) },
      {
        key: "s",
        label: "Suite donnée",
        render: (r) =>
          r.outcome ? (
            `${r.outcome}${r.outcome_on ? ` (${day(r.outcome_on)})` : ""}`
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      },
    ],
  },
  "/negociateurs": {
    table: "immo_negotiators",
    pole: "Pilotage",
    title: "Performance par négociateur",
    addLabel: "Nouveau négociateur",
    description:
      "Mandats rentrés, transactions conclues, CA d'honoraires et commissions de chaque conseiller, comparés à son objectif annuel.",
    needs: ["immo_mandates", "immo_transactions"],
    kpis: ({ rows, refs }) => {
      const tx = (refs.immo_transactions ?? []).filter((t) => t.status !== "Annulée");
      const target = rows.reduce((s, r) => s + num(r.annual_target), 0),
        ht = tx.reduce((s, t) => s + num(t.fee_ht), 0);
      return [
        {
          label: "Négociateurs actifs",
          value: String(rows.filter((r) => r.active !== false).length),
        },
        { label: "CA honoraires HT", value: eur(ht), tone: "success" },
        { label: "Objectif annuel cumulé", value: eur(target) },
        {
          label: "Atteinte de l'objectif",
          value: target ? `${Math.round((ht / target) * 100)} %` : "—",
          tone: "info",
        },
      ];
    },
    cols: ({ refs }) => {
      const stats = (id: string) => {
        const m = (refs.immo_mandates ?? []).filter((x) => x.negotiator_id === id);
        const t = (refs.immo_transactions ?? []).filter(
          (x) => x.negotiator_id === id && x.status !== "Annulée",
        );
        return {
          m: m.length,
          ex: m.filter((x) => String(x.mandate_type).includes("Exclusif")).length,
          t: t.length,
          ht: t.reduce((s, x) => s + num(x.fee_ht), 0),
          com: t.reduce((s, x) => s + num(x.commission_ht), 0),
          vol: t.reduce((s, x) => s + num(x.amount), 0),
        };
      };
      return [
        {
          key: "n",
          label: "Négociateur",
          render: (r) => <span className="font-medium">{txt(r.name)}</span>,
        },
        { key: "r", label: "Rôle", render: (r) => txt(r.role) },
        { key: "m", label: "Mandats", align: "right", render: (r) => String(stats(r.id).m) },
        {
          key: "ex",
          label: "Dont exclusifs",
          align: "right",
          render: (r) => String(stats(r.id).ex),
        },
        { key: "t", label: "Transactions", align: "right", render: (r) => String(stats(r.id).t) },
        { key: "vol", label: "Volume", align: "right", render: (r) => eur(stats(r.id).vol) },
        {
          key: "ht",
          label: "CA honoraires HT",
          align: "right",
          render: (r) => eur(stats(r.id).ht),
        },
        { key: "obj", label: "Objectif", align: "right", render: (r) => eur(num(r.annual_target)) },
        {
          key: "at",
          label: "Atteinte",
          align: "right",
          render: (r) =>
            num(r.annual_target)
              ? `${Math.round((stats(r.id).ht / num(r.annual_target)) * 100)} %`
              : "—",
        },
        {
          key: "rt",
          label: "Rétrocession",
          align: "right",
          render: (r) => pct(r.retrocession_rate),
        },
        {
          key: "com",
          label: "Commissions HT",
          align: "right",
          render: (r) => eur(stats(r.id).com),
        },
        {
          key: "a",
          label: "Statut",
          render: (r) => (
            <Status tone={r.active === false ? "neutral" : "success"}>
              {r.active === false ? "Inactif" : "Actif"}
            </Status>
          ),
        },
      ];
    },
  },
  "/bons-de-visite": {
    table: "immo_visit_slips",
    pole: "Pipeline & Ventes",
    title: "Bons de visite signés",
    description:
      "Bons signés par les visiteurs sur le téléphone des négociateurs, avec leur compte rendu. Ils protègent la commission si le bien est acheté sans l'agence ; un bon signé ne peut plus être modifié.",
    needs: ["immo_negotiators", "immo_mandates"],
    rowActions: ({ row, rctx }) => <VisitSlipPdfButton ctx={rctx} row={row} />,
    kpis: ({ rows }) => [
      { label: "Bons signés", value: String(rows.length) },
      {
        label: "Ce mois-ci",
        value: String(
          rows.filter(
            (r) => String(r.visited_at ?? "").slice(0, 7) === new Date().toISOString().slice(0, 7),
          ).length,
        ),
        tone: "info",
      },
      {
        label: "Avec compte rendu",
        value: String(rows.filter((r) => r.feedback_interest).length),
        tone: "success",
      },
      {
        label: "Visiteurs très intéressés (4-5)",
        value: String(rows.filter((r) => Number(r.feedback_interest ?? 0) >= 4).length),
        tone: "warning",
      },
    ],
    cols: (ctx) => [
      { key: "d", label: "Visite", render: (r) => dayTime(r.visited_at) },
      {
        key: "v",
        label: "Visiteur",
        render: (r) => <span className="font-medium">{txt(r.visitor_name)}</span>,
      },
      {
        key: "t",
        label: "Contact",
        render: (r) => [r.visitor_phone, r.visitor_email].filter(Boolean).join(" · ") || "—",
      },
      {
        key: "b",
        label: "Bien",
        render: (r) =>
          cell(r, "property_label")
            ? String(cell(r, "property_label"))
            : label(ctx, "immo_mandates", r.mandate_id, "ref"),
      },
      {
        key: "n",
        label: "Négociateur",
        render: (r) => label(ctx, "immo_negotiators", r.negotiator_id, "name"),
      },
      {
        key: "i",
        label: "Intérêt",
        align: "right",
        render: (r) => (r.feedback_interest ? `${r.feedback_interest}/5` : "—"),
      },
      { key: "p", label: "Points positifs", render: (r) => txt(r.feedback_positive) },
      { key: "x", label: "Freins", render: (r) => txt(r.feedback_negative) },
      { key: "pr", label: "Avis prix", render: (r) => txt(r.feedback_price) },
    ],
  },
  "/trajets": {
    table: "immo_trips",
    pole: "Facturation & Trésorerie",
    title: "Trajets des négociateurs",
    description:
      "Kilomètres déclarés par les négociateurs pour leurs visites et estimations. Le montant des indemnités dépend de la puissance fiscale du véhicule.",
    needs: ["immo_negotiators", "immo_mandates"],
    header: ({ rctx }) => <TripsIk companyId={rctx.company.id} />,
    cols: (ctx) => [
      { key: "d", label: "Date", render: (r) => day(r.trip_date) },
      {
        key: "n",
        label: "Négociateur",
        render: (r) => label(ctx, "immo_negotiators", r.negotiator_id, "name"),
      },
      { key: "p", label: "Motif", render: (r) => txt(r.purpose) },
      {
        key: "m",
        label: "Mandat",
        render: (r) => label(ctx, "immo_mandates", r.mandate_id, "ref"),
      },
      { key: "k", label: "Km", align: "right", render: (r) => num(r.km).toLocaleString("fr-FR") },
    ],
  },
  "/biens-geres": {
    table: "immo_properties",
    pole: "Location & Gestion locative",
    title: "Biens gérés",
    addLabel: "Nouveau bien",
    description:
      "Logements en gestion ou à louer : propriétaire, zone, honoraires de gestion et plafonds d'honoraires du locataire (loi ALUR) calculés automatiquement.",
    needs: ["immo_leases", "immo_negotiators"],
    kpis: ({ rows, refs }) => {
      const parc = rows.filter((r) => r.status !== "Sorti du parc");
      const rented = parc.filter((r) => r.status === "Loué").length;
      const leases = (refs.immo_leases ?? []).filter((l) => l.status !== "Terminé");
      return [
        { label: "Biens gérés", value: String(parc.length) },
        {
          label: "Taux d'occupation",
          value: parc.length ? `${Math.round((rented / parc.length) * 100)} %` : "—",
          tone: "info",
        },
        {
          label: "Vacants ou à louer",
          value: String(parc.filter((r) => r.status === "Vacant" || r.status === "À louer").length),
          tone: "warning",
        },
        {
          label: "Loyers hors charges / mois",
          value: eur(leases.reduce((s, l) => s + num(l.rent_hc), 0)),
          tone: "success",
        },
      ];
    },
    cols: (ctx) => [
      { key: "ref", label: "N°", render: (r) => <span className="font-medium">{txt(r.ref)}</span> },
      {
        key: "a",
        label: "Logement",
        render: (r) => [r.address, r.city].filter(Boolean).join(", ") || "—",
      },
      {
        key: "t",
        label: "Type",
        render: (r) =>
          [r.property_type, r.surface ? `${num(r.surface)} m²` : "", r.furnished ? "meublé" : ""]
            .filter(Boolean)
            .join(" · ") || "—",
      },
      { key: "o", label: "Propriétaire", render: (r) => txt(r.owner_name) },
      {
        key: "l",
        label: "Loyer actuel",
        align: "right",
        render: (r) => {
          const l = (ctx.refs.immo_leases ?? []).find(
            (x) => x.property_id === r.id && x.status !== "Terminé",
          );
          return l ? eur(num(l.rent_hc)) : "—";
        },
      },
      { key: "h", label: "Gestion", align: "right", render: (r) => pct(r.management_fee_rate) },
      {
        key: "p",
        label: "Plafond honoraires locataire",
        align: "right",
        render: (r) => {
          if (!r.surface) return "—";
          const c = tenantFeeCaps(num(r.surface), String(r.zone) as Zone);
          return `${eur(c.bail)} + EDL ${eur(c.edl)}`;
        },
      },
      {
        key: "s",
        label: "Statut",
        render: (r) => (
          <Status
            tone={
              r.status === "Loué"
                ? "success"
                : r.status === "Vacant" || r.status === "À louer"
                  ? "warning"
                  : "neutral"
            }
          >
            {txt(r.status)}
          </Status>
        ),
      },
    ],
    rowActions: ({ row, rctx }) => <PropertyOwnerActions ctx={rctx} row={row} />,
  },
  "/baux": {
    table: "immo_leases",
    pole: "Location & Gestion locative",
    title: "Baux",
    addLabel: "Nouveau bail",
    description:
      "Baux en cours : loyer, charges, dépôt de garantie (plafonné), révision IRL, préavis et restitution du dépôt. Un bail créé passe le bien en « Loué ».",
    needs: ["immo_properties", "immo_inspections"],
    kpis: ({ rows }) => {
      const live = rows.filter((r) => r.status !== "Terminé");
      return [
        { label: "Baux en cours", value: String(live.length) },
        {
          label: "Loyers hors charges / mois",
          value: eur(live.reduce((s, r) => s + num(r.rent_hc), 0)),
          tone: "success",
        },
        {
          label: "Charges / mois",
          value: eur(live.reduce((s, r) => s + num(r.charges), 0)),
          tone: "info",
        },
        {
          label: "Dépôts détenus",
          value: eur(
            rows.filter((r) => !r.deposit_returned_on).reduce((s, r) => s + num(r.deposit), 0),
          ),
        },
      ];
    },
    cols: (ctx) => [
      { key: "ref", label: "N°", render: (r) => <span className="font-medium">{txt(r.ref)}</span> },
      { key: "t", label: "Locataire", render: (r) => txt(r.tenant_name) },
      {
        key: "b",
        label: "Bien",
        render: (r) => label(ctx, "immo_properties", r.property_id, "address"),
      },
      { key: "l", label: "Loyer HC", align: "right", render: (r) => eur(num(r.rent_hc)) },
      { key: "c", label: "Charges", align: "right", render: (r) => eur(num(r.charges)) },
      { key: "d", label: "Dépôt", align: "right", render: (r) => eur(num(r.deposit)) },
      { key: "s", label: "Début", render: (r) => day(r.start_on) },
      { key: "e", label: "Fin", render: (r) => day(r.end_on) },
      { key: "r", label: "Révision", render: (r) => day(r.next_revision_on) },
      {
        key: "st",
        label: "Statut",
        render: (r) => (
          <Status
            tone={
              r.status === "En cours" ? "success" : r.status === "Terminé" ? "neutral" : "warning"
            }
          >
            {txt(r.status)}
          </Status>
        ),
      },
    ],
    rowActions: ({ row, rctx }) => <LeaseActions ctx={rctx} row={row} />,
  },
  "/loyers": {
    table: "immo_rent_calls",
    pole: "Location & Gestion locative",
    title: "Loyers & quittances",
    description:
      "Appels de loyer mensuels, encaissements (totaux ou partiels), relances des impayés et quittances PDF au nom du bailleur.",
    needs: ["immo_leases", "immo_properties"],
    deletable: true,
    sort: (a, b) => String(b.period).localeCompare(String(a.period)),
    header: ({ rctx, rows }) => <RentCallsHeader ctx={rctx} rows={rows} />,
    rowActions: ({ row, rctx }) => <RentCallActions ctx={rctx} row={row} />,
    kpis: ({ rows, refs }) => {
      const t = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
      const month = rows.filter((r) => String(r.period).startsWith(t.slice(0, 7)));
      const due = month.reduce((s, r) => s + num(r.amount_due), 0);
      const paid = month.reduce((s, r) => s + num(r.amount_paid), 0);
      const late = rows.filter((r) => {
        const l = (refs.immo_leases ?? []).find((x) => x.id === r.lease_id);
        return callStatus(r, l?.payment_day, t) === "En retard";
      });
      return [
        { label: "Appelé ce mois-ci", value: eur(due) },
        { label: "Encaissé ce mois-ci", value: eur(paid), tone: "success" },
        {
          label: "Taux d'encaissement",
          value: due ? `${Math.round((paid / due) * 100)} %` : "—",
          tone: "info",
        },
        {
          label: "Impayés (tous mois)",
          value: eur(late.reduce((s, r) => s + num(r.amount_due) - num(r.amount_paid), 0)),
          tone: late.length ? "danger" : "success",
        },
      ];
    },
    cols: (ctx) => {
      const t = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
      const lease = (r: Row) => (ctx.refs.immo_leases ?? []).find((x) => x.id === r.lease_id);
      return [
        {
          key: "p",
          label: "Période",
          render: (r) =>
            new Date(`${String(r.period).slice(0, 7)}-01T12:00:00`).toLocaleDateString("fr-FR", {
              month: "long",
              year: "numeric",
            }),
        },
        { key: "t", label: "Locataire", render: (r) => txt(lease(r)?.tenant_name) },
        {
          key: "b",
          label: "Bien",
          render: (r) => label(ctx, "immo_properties", lease(r)?.property_id, "address"),
        },
        { key: "d", label: "Dû", align: "right", render: (r) => eur(num(r.amount_due)) },
        { key: "pa", label: "Payé", align: "right", render: (r) => eur(num(r.amount_paid)) },
        { key: "po", label: "Payé le", render: (r) => day(r.paid_on) },
        {
          key: "e",
          label: "Date de paiement prévue",
          render: (r) => day(dueDate(String(r.period), lease(r)?.payment_day)),
        },
        {
          key: "s",
          label: "Statut",
          render: (r) => {
            const st = callStatus(r, lease(r)?.payment_day, t);
            return (
              <Status
                tone={
                  st === "Payé"
                    ? "success"
                    : st === "En retard"
                      ? "danger"
                      : st === "Partiel"
                        ? "warning"
                        : "info"
                }
              >
                {st}
              </Status>
            );
          },
        },
        { key: "r", label: "Relance", render: (r) => day(r.last_reminder_on) },
      ];
    },
  },
  "/reversements": {
    table: "immo_owner_payouts",
    pole: "Location & Gestion locative",
    title: "Comptes rendus de gestion",
    description:
      "Compte rendu mensuel par propriétaire : loyers encaissés, honoraires de gestion déduits, dépenses avancées, montant à reverser (PDF).",
    needs: ["immo_properties"],
    sort: (a, b) => String(b.period).localeCompare(String(a.period)),
    header: ({ rctx }) => (
      <>
        <ToolStatusBadge companyId={rctx.company.id} tool="dictees" />
        <PayoutsHeader ctx={rctx} />
      </>
    ),
    rowActions: ({ row, rctx }) => <PayoutActions ctx={rctx} row={row} />,
    kpis: ({ rows }) => {
      const y = String(new Date().getFullYear());
      return [
        {
          label: "À reverser",
          value: eur(rows.filter((r) => !r.paid_on).reduce((s, r) => s + num(r.net_amount), 0)),
          tone: "warning",
        },
        {
          label: `Honoraires de gestion TTC ${y}`,
          value: eur(
            rows
              .filter((r) => String(r.period).startsWith(y))
              .reduce((s, r) => s + num(r.fees_ttc), 0),
          ),
          tone: "success",
        },
        { label: "Comptes rendus", value: String(rows.length) },
      ];
    },
    cols: () => [
      {
        key: "p",
        label: "Période",
        render: (r) =>
          new Date(`${String(r.period).slice(0, 7)}-01T12:00:00`).toLocaleDateString("fr-FR", {
            month: "long",
            year: "numeric",
          }),
      },
      { key: "o", label: "Propriétaire", render: (r) => txt(r.owner_name) },
      { key: "c", label: "Encaissé", align: "right", render: (r) => eur(num(r.rents_collected)) },
      { key: "f", label: "Honoraires TTC", align: "right", render: (r) => eur(num(r.fees_ttc)) },
      { key: "x", label: "Dépenses", align: "right", render: (r) => eur(num(r.expenses)) },
      {
        key: "n",
        label: "Net à reverser",
        align: "right",
        render: (r) => <strong>{eur(num(r.net_amount))}</strong>,
      },
      {
        key: "m",
        label: "Commentaire de gestion",
        render: (r) =>
          r.comment ? <span className="whitespace-pre-line text-xs">{txt(r.comment)}</span> : "—",
      },
    ],
  },
  "/charges-biens": {
    table: "immo_property_expenses",
    pole: "Location & Gestion locative",
    title: "Travaux des biens",
    addLabel: "Nouvelle dépense",
    description:
      "Travaux, réparations et frais avancés par l'agence pour le compte des propriétaires : ils sont déduits du reversement du mois de la dépense.",
    needs: ["immo_properties"],
    sort: (a, b) => String(b.spent_on).localeCompare(String(a.spent_on)),
    kpis: ({ rows }) => {
      const m = new Date().toISOString().slice(0, 7),
        y = m.slice(0, 4);
      return [
        {
          label: "Ce mois-ci",
          value: eur(
            rows
              .filter((r) => String(r.spent_on).startsWith(m))
              .reduce((s, r) => s + num(r.amount), 0),
          ),
        },
        {
          label: `Cumul ${y}`,
          value: eur(
            rows
              .filter((r) => String(r.spent_on).startsWith(y))
              .reduce((s, r) => s + num(r.amount), 0),
          ),
          tone: "info",
        },
      ];
    },
    cols: (ctx) => [
      { key: "d", label: "Date", render: (r) => day(r.spent_on) },
      {
        key: "b",
        label: "Bien",
        render: (r) => label(ctx, "immo_properties", r.property_id, "address"),
      },
      { key: "l", label: "Nature", render: (r) => txt(r.label) },
      { key: "f", label: "Fournisseur", render: (r) => txt(r.supplier) },
      { key: "m", label: "Montant TTC", align: "right", render: (r) => eur(num(r.amount)) },
      {
        key: "r",
        label: "Récupérable",
        render: (r) => (r.recoverable ? <Status tone="info">Locataire</Status> : "—"),
      },
    ],
  },
  "/candidats-location": {
    table: "immo_applicants",
    pole: "Location & Gestion locative",
    title: "Candidats locataires",
    addLabel: "Nouveau candidat",
    description:
      "Dossiers de candidats : revenus, garant, étape (reçu, complet, visite, accepté). Ne demandez que les pièces autorisées par la loi.",
    needs: ["immo_properties"],
    kpis: ({ rows }) => [
      { label: "Dossiers", value: String(rows.length) },
      {
        label: "À traiter",
        value: String(
          rows.filter((r) => r.status === "Dossier reçu" || r.status === "Dossier complet").length,
        ),
        tone: "warning",
      },
      {
        label: "Acceptés",
        value: String(rows.filter((r) => r.status === "Accepté").length),
        tone: "success",
      },
    ],
    cols: (ctx) => [
      { key: "ref", label: "N°", render: (r) => <span className="font-medium">{txt(r.ref)}</span> },
      { key: "n", label: "Candidat", render: (r) => txt(r.name) },
      {
        key: "b",
        label: "Bien visé",
        render: (r) => label(ctx, "immo_properties", r.property_id, "address"),
      },
      {
        key: "c",
        label: "Contact",
        render: (r) => [r.phone, r.email].filter(Boolean).join(" · ") || "—",
      },
      {
        key: "i",
        label: "Revenus / mois",
        align: "right",
        render: (r) => (r.monthly_income ? eur(num(r.monthly_income)) : "—"),
      },
      { key: "g", label: "Garant", render: (r) => txt(r.guarantor) },
      {
        key: "s",
        label: "Étape",
        render: (r) => (
          <Status
            tone={
              r.status === "Accepté"
                ? "success"
                : r.status === "Refusé" || r.status === "Désisté"
                  ? "neutral"
                  : "info"
            }
          >
            {txt(r.status)}
          </Status>
        ),
      },
    ],
  },
  "/etats-des-lieux": {
    table: "immo_inspections",
    pole: "Location & Gestion locative",
    title: "États des lieux",
    addLabel: "Nouvel état des lieux",
    description:
      "États des lieux d'entrée et de sortie, signés à l'écran par le locataire. Un état des lieux signé est verrouillé. Le plafond d'honoraires de l'état des lieux est indiqué sur la fiche du bien.",
    needs: ["immo_leases", "immo_properties"],
    sort: (a, b) => String(b.done_on).localeCompare(String(a.done_on)),
    header: ({ rctx }) => <InspectionTemplateHeader ctx={rctx} />,
    formHeader: ({ companyId, form }) => <InspectionDictation companyId={companyId} form={form} />,
    rowActions: ({ row, rctx }) => <InspectionActions ctx={rctx} row={row} />,
    cols: (ctx) => [
      { key: "d", label: "Date", render: (r) => day(r.done_on) },
      {
        key: "k",
        label: "Type",
        render: (r) => <Status tone={r.kind === "Entrée" ? "info" : "brand"}>{txt(r.kind)}</Status>,
      },
      {
        key: "l",
        label: "Locataire",
        render: (r) => label(ctx, "immo_leases", r.lease_id, "tenant_name"),
      },
      { key: "c", label: "Clés", align: "right", render: (r) => txt(r.keys_count) },
      {
        key: "o",
        label: "Conforme",
        render: (r) => (r.conforming ? "Oui" : <Status tone="warning">Dégradations</Status>),
      },
      {
        key: "s",
        label: "Signature",
        render: (r) =>
          r.signed_on ? (
            <Status tone="success">Signé le {day(r.signed_on)}</Status>
          ) : (
            <Status tone="warning">À signer</Status>
          ),
      },
    ],
  },
  "/bareme": {
    table: "immo_fee_scale",
    pole: "Conformité & Partenaires",
    title: "Barème d'honoraires",
    addLabel: "Nouvelle tranche",
    description:
      "Barème affiché en vitrine (arrêté du 10/01/2017), exprimé TTC. Utilisé automatiquement pour les mandats dont le taux n'est pas saisi.",
    cols: () => [
      {
        key: "o",
        label: "Opération",
        render: (r) => (r.operation === "location" ? "Location" : "Vente"),
      },
      { key: "min", label: "À partir de", align: "right", render: (r) => eur(num(r.min_price)) },
      {
        key: "max",
        label: "Jusqu'à (exclu)",
        align: "right",
        render: (r) => (r.max_price == null ? "Sans plafond" : eur(num(r.max_price))),
      },
      { key: "t", label: "Taux TTC", align: "right", render: (r) => pct(r.rate_ttc) },
      {
        key: "f",
        label: "Forfait TTC",
        align: "right",
        render: (r) => (r.fixed_ttc == null ? "—" : eur(num(r.fixed_ttc))),
      },
      { key: "l", label: "Libellé", render: (r) => txt(r.label) },
    ],
  },
};

/** Valeur affichée dans le formulaire pour un champ (conversion inverse de celle du serveur). */
function formValue(f: Field, row: Row | null): string {
  const v = cell(row, f.key);
  if (v === null || v === undefined)
    return f.kind === "date" &&
      !row &&
      (f.key === "taken_on" ||
        f.key === "entered_on" ||
        f.key === "act_date" ||
        f.key === "registered_on")
      ? new Date().toISOString().slice(0, 10)
      : "";
  if (f.kind === "percent") return String(Math.round(num(v) * 10000) / 100);
  if (f.kind === "datetime") {
    const d = new Date(String(v));
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  if (f.key === "stage") return stageName(v);
  return String(v);
}

export function FieldInput({
  f,
  row,
  refs,
  locked,
  employees = [],
}: {
  f: Field;
  row: Row | null;
  refs: Ctx["refs"];
  locked: boolean;
  employees?: { id: string; name: string }[];
}) {
  const id = `immo-${f.key}`,
    value = formValue(f, row);
  const common = {
    id,
    name: f.key,
    defaultValue: value,
    disabled: locked,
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
            {o || "—"}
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
            {txt(cell(r, f.ref!.label))}
          </option>
        ))}
      </select>
    );
  else if (f.kind === "employee")
    input = (
      <select {...common} className="native-select w-full">
        <option value="">— Aucun compte relié —</option>
        {employees.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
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
        defaultChecked={row ? cell(row, f.key) !== false : !f.defaultOff}
        disabled={locked}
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
            : f.kind === "datetime"
              ? "datetime-local"
              : ["number", "money", "percent"].includes(f.kind)
                ? "number"
                : f.key === "email"
                  ? "email"
                  : "text"
        }
        step={f.kind === "percent" ? "0.01" : f.kind === "money" ? "0.01" : "any"}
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

export function ImmoModule({ company, path }: { company: Company; path: string }) {
  const def = IMMO_MODULES[path]!;
  const list = useServerFn(listImmo),
    save = useServerFn(saveImmo),
    remove = useServerFn(deleteImmo);
  const qc = useQueryClient();
  const key = (t: ImmoTable) => ["immo", company.id, t];
  const main = useQuery({
    queryKey: key(def.table),
    queryFn: () => list({ data: { table: def.table, companyId: company.id } }),
  });
  const needs = def.needs ?? [];
  const extra = useQuery({
    queryKey: ["immo-refs", company.id, ...needs],
    queryFn: async () =>
      Object.fromEntries(
        await Promise.all(
          needs.map(
            async (t) => [t, await list({ data: { table: t, companyId: company.id } })] as const,
          ),
        ),
      ) as Ctx["refs"],
    enabled: needs.length > 0,
  });
  const listStaff = useServerFn(listBusiness);
  const employees = useQuery({
    queryKey: ["immo-employees", company.id],
    queryFn: async () =>
      (await listStaff({ data: { companyId: company.id, table: "employees" } })).map((e) => ({
        id: e.id,
        name: e.name,
      })),
    enabled: def.table === "immo_negotiators",
  });
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Row | null | undefined>(undefined);
  const [formEl, setFormEl] = useState<HTMLFormElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const ctx: Ctx = { rows: main.data ?? [], refs: (extra.data ?? {}) as Ctx["refs"] };
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = def.sort ? [...ctx.rows].sort(def.sort) : ctx.rows;
    return q
      ? base.filter((r) =>
          Object.values(r).some((v) =>
            String(v ?? "")
              .toLowerCase()
              .includes(q),
          ),
        )
      : base;
  }, [ctx.rows, search, def]);
  const hoguet = def.table === "immo_hoguet_register";

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      values: Record<string, unknown> = {};
    for (const f of FIELDS[def.table])
      values[f.key] = f.kind === "bool" ? form.get(f.key) === "on" : (form.get(f.key) ?? "");
    setBusy(true);
    setError("");
    try {
      await save({
        data: {
          table: def.table,
          companyId: company.id,
          ...(editing?.id ? { id: editing.id } : {}),
          values,
        },
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["immo", company.id] }),
        qc.invalidateQueries({ queryKey: ["immo-refs", company.id] }),
      ]);
      setEditing(undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  }
  async function del(r: Row) {
    if (!window.confirm("Supprimer cette ligne ? Cette action est définitive.")) return;
    try {
      await remove({ data: { table: def.table, companyId: company.id, id: r.id } });
      await qc.invalidateQueries({ queryKey: ["immo", company.id] });
      await qc.invalidateQueries({ queryKey: ["immo-refs", company.id] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Suppression impossible");
    }
  }

  const readOnly = FIELDS[def.table].length === 0;
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["immo", company.id] }),
      qc.invalidateQueries({ queryKey: ["immo-refs", company.id] }),
    ]);
  const [lineView, setLineView] = useState(false);
  const rctx: RentalCtx = { company, refs: ctx.refs, refresh };
  const invoices = useQuery({
    queryKey: ["immo-invoices", company.id],
    queryFn: async () =>
      (await listStaff({ data: { companyId: company.id, table: "invoices" } })).map((i) => ({
        id: i.id,
        status: String(i.status ?? ""),
        number: String(i["number"] ?? ""),
      })),
    enabled: def.table === "immo_transactions",
  });
  const actionCol: Col<Row> = {
    key: "_a",
    label: "",
    render: (r) => (
      <div className="flex items-center gap-1">
        {def.rowActions?.({ row: r, rctx })}
        {def.table === "immo_transactions" && (
          <FeeInvoiceAction
            company={company}
            row={r}
            invoices={invoices.data ?? []}
            onDone={() => qc.invalidateQueries({ queryKey: ["immo", company.id] })}
          />
        )}
        {!readOnly && (
          <Button
            size="sm"
            variant="ghost"
            aria-label="Modifier"
            onClick={() => {
              setError("");
              setEditing(r);
            }}
            disabled={(hoguet && Boolean(r.outcome)) || Boolean(r.signed_on)}
          >
            <Pencil />
          </Button>
        )}
        {!def.readOnlyDelete && (!readOnly || def.deletable) && (
          <Button size="sm" variant="ghost" aria-label="Supprimer" onClick={() => del(r)}>
            <Trash2 />
          </Button>
        )}
      </div>
    ),
  };

  return (
    <>
      <PageHeader
        pole={def.pole}
        title={def.title}
        description={def.description}
        actions={
          readOnly ? undefined : (
            <Button
              onClick={() => {
                setError("");
                setEditing(null);
              }}
            >
              <Plus /> {def.addLabel ?? "Ajouter"}
            </Button>
          )
        }
      />
      {def.notice}
      {def.header?.({ rctx, rows })}
      {(def.table === "immo_properties" || def.table === "immo_leases") && (
        <div className="flex justify-end">
          <ImmoImport
            companyId={company.id}
            table={def.table}
            refs={rctx.refs}
            label={def.table === "immo_properties" ? "des biens" : "des baux"}
          />
        </div>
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
      {error && editing === undefined && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {error}
        </p>
      )}
      {def.table === "immo_rent_calls" && (
        <div className="mb-3 flex gap-2">
          <Button variant={lineView ? "outline" : "default"} onClick={() => setLineView(false)}>
            Par locataire
          </Button>
          <Button variant={lineView ? "default" : "outline"} onClick={() => setLineView(true)}>
            Ligne par ligne
          </Button>
        </div>
      )}
      {def.table === "immo_rent_calls" && !lineView ? (
        <Panel title="Fiches locataires">
          <div className="p-3">
            <TenantRentSummary ctx={rctx} rows={rows} />
          </div>
        </Panel>
      ) : (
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
              {readOnly
                ? "Aucune ligne pour l'instant."
                : `Aucune ligne pour l'instant. Cliquez sur « ${def.addLabel ?? "Ajouter"} ».`}
            </p>
          ) : (
            <DataTable
              rows={rows}
              cols={
                readOnly && !def.rowActions && !def.deletable
                  ? def.cols(ctx)
                  : def.rowActions
                    ? [actionCol, ...def.cols(ctx)]
                    : [...def.cols(ctx), actionCol]
              }
            />
          )}
        </Panel>
      )}
      <Dialog open={editing !== undefined} onOpenChange={(o) => !o && setEditing(undefined)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing
                ? `Modifier ${txt(editing.ref ?? editing.name ?? (editing.order_no ? `l'inscription n° ${editing.order_no}` : ""))}`
                : (def.addLabel ?? "Ajouter")}
            </DialogTitle>
            <DialogDescription>
              {hoguet && editing
                ? "Inscription verrouillée : vous pouvez seulement ajouter la suite donnée."
                : "Les champs marqués * sont obligatoires."}
            </DialogDescription>
          </DialogHeader>
          <form ref={setFormEl} onSubmit={submit} className="space-y-4">
            {!editing && def.formHeader?.({ companyId: company.id, form: formEl })}
            <div className="grid gap-4 sm:grid-cols-2">
              {FIELDS[def.table].map((f) => (
                <FieldInput
                  key={f.key}
                  f={f}
                  row={editing ?? null}
                  refs={ctx.refs}
                  employees={employees.data ?? []}
                  locked={Boolean(editing && f.createOnly)}
                />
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
    </>
  );
}

/** Bouton « Facturer » d'une transaction : crée le brouillon de facture d'honoraires, puis renvoie vers Factures. */
function FeeInvoiceAction({
  company,
  row,
  invoices,
  onDone,
}: {
  company: Company;
  row: Row;
  invoices: { id: string; status: string; number: string }[];
  onDone: () => void;
}) {
  const create = useServerFn(createFeeInvoice),
    qc = useQueryClient();
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [payer, setPayer] = useState<"vendeur" | "acquereur">("vendeur");
  const inv = row.invoice_id ? invoices.find((i) => i.id === row.invoice_id) : undefined;
  if (inv)
    return (
      <Button asChild size="sm" variant="outline" title="Ouvrir la facture">
        <Link to="/factures">
          {inv.status === "Brouillon" ? "Facture à émettre" : `Facture ${inv.number}`}
        </Link>
      </Button>
    );
  if (row.status === "Annulée") return null;
  async function go() {
    setBusy(true);
    setError("");
    try {
      await create({ data: { companyId: company.id, transactionId: row.id, payer } });
      await qc.invalidateQueries({ queryKey: ["immo-invoices", company.id] });
      onDone();
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Facture impossible");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        <Receipt />
        Facturer
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Facture d'honoraires {String(row.ref ?? "")}</DialogTitle>
            <DialogDescription>
              {eur(Number(row.fee_ht ?? 0))} HT · {eur(Number(row.fee_ttc ?? 0))} TTC. La facture
              est créée en brouillon : relisez-la puis émettez-la depuis « Factures d'honoraires »
              (numéro définitif, facture électronique, comptabilité et TVA).
            </DialogDescription>
          </DialogHeader>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Honoraires à la charge de</legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="payer"
                checked={payer === "vendeur"}
                onChange={() => setPayer("vendeur")}
              />
              Vendeur / bailleur : {String(row.seller_name || "—")}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="payer"
                checked={payer === "acquereur"}
                onChange={() => setPayer("acquereur")}
              />
              Acquéreur / locataire : {String(row.buyer_name || "—")}
            </label>
          </fieldset>
          <p className="text-xs text-muted-foreground">
            Le client payeur est repris du mandat ou de vos clients ; à défaut, il est créé.
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button onClick={go} disabled={busy}>
              {busy ? "Création…" : "Créer la facture"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
