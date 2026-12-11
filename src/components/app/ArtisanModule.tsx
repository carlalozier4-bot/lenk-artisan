import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRightLeft,
  CheckCircle2,
  ClipboardCopy,
  CreditCard,
  FileDown,
  FilePlus2,
  FileText,
  Mail,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Undo2,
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
import { DictateButton } from "./VoiceDictation";
import { ArtExpenseScan } from "./ArtExpenseScan";
import {
  artOrderPaymentLink,
  convertReservation,
  createCreditNote,
  createQuoteFromRequest,
  deleteArt,
  generateArtLabels,
  refundWithdrawal,
  getArtSettings,
  listArt,
  listArtView,
  saveArt,
  sendArtInvoiceFn,
} from "@/lib/artisan.functions";
import {
  ART_FIELDS,
  acol,
  labelText,
  parseVoiceCustomer,
  parseVoiceOrder,
  sdsNeedsUfi,
  burnDiagnosis,
  customerLabel,
  frDate,
  productLabel,
  type ArtField,
  type ArtRow,
  type ArtTable,
  type ArtView,
} from "@/lib/artisan";
import { eur, pct } from "@/lib/fmt";
import type { Company } from "@/types/btp";

const num = (v: unknown) => Number(v ?? 0) || 0;
export const txt = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
export const aday = (v: unknown) => (v ? frDate(v) : "—");
const money = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : eur(num(v)));
const today = () => new Date().toISOString().slice(0, 10);

export type ArtRefs = Partial<Record<ArtTable | ArtView, ArtRow[]>>;
type Ctx = { rows: ArtRow[]; refs: ArtRefs };
type Tone = "success" | "warning" | "danger" | "info";
type ModuleDef = {
  table: ArtTable;
  pole: string;
  title: string;
  description: string;
  addLabel: string;
  needs?: (ArtTable | ArtView)[];
  /** Vue calculée dont les colonnes complètent chaque ligne (même id). */
  view?: ArtView;
  filter?: (r: ArtRow) => boolean;
  defaults?: Record<string, string | number | boolean>;
  cols: (ctx: Ctx) => Col<ArtRow>[];
  kpis?: (ctx: Ctx) => { label: string; value: string; tone?: Tone }[];
  notice?: ReactNode;
};

const tone = (s: unknown): Tone =>
  [
    "Payé",
    "Payée",
    "Livrée",
    "Expédiée",
    "Remise en main propre",
    "Fait",
    "Publiée",
    "Acceptée",
    "Terminée",
    "Fidèle",
    "Mèche validée",
  ].includes(String(s))
    ? "success"
    : ["Annulée", "Remboursé", "Refusée", "Abandonné", "Arrêtée", "Inactive"].includes(String(s))
      ? "danger"
      : [
            "En attente",
            "À préparer",
            "Nouvelle",
            "À faire",
            "En cours",
            "À tourner",
            "À monter",
            "Lien de paiement envoyé",
            "Devis envoyé",
          ].includes(String(s))
        ? "warning"
        : "info";
export const badge = (s: unknown) => <Status tone={tone(s)}>{txt(s)}</Status>;
const byId = (ctx: Ctx, t: ArtTable | ArtView, id: unknown) =>
  ctx.refs[t]?.find((r) => r.id === id);
const prodName = (ctx: Ctx, id: unknown) => {
  const p = byId(ctx, "art_products", id);
  return p ? productLabel(p) : "—";
};
const custName = (ctx: Ctx, id: unknown) => {
  const c = byId(ctx, "art_customers", id);
  return c ? customerLabel(c) : "—";
};
const sum = (rows: ArtRow[], k: string) => rows.reduce((a, r) => a + num(acol(r, k)), 0);
const thisMonth = (v: unknown) => String(v ?? "").slice(0, 7) === today().slice(0, 7);

const extLink = (u: unknown, label: string) =>
  typeof u === "string" && /^https:\/\//.test(u) ? (
    <a href={u} target="_blank" rel="noopener noreferrer" className="text-primary underline">
      {label}
    </a>
  ) : (
    "—"
  );

export const ART_MODULES: Record<string, ModuleDef> = {
  /* ───────────── Ventes ───────────── */
  "/commandes": {
    table: "art_orders",
    pole: "Ventes",
    title: "Commandes",
    addLabel: "Nouvelle commande",
    description:
      "Ventes, paiements et expéditions. « Payé » attribue le n° de facture et la date d'encaissement ; « Expédiée » note la date d'envoi. Le livre des recettes et l'URSSAF se remplissent tout seuls.",
    needs: ["art_customers", "art_products"],
    defaults: { quantity: 1, payment_status: "En attente", status: "À préparer" },
    kpis: ({ rows }) => {
      const live = rows.filter((r) => r.status !== "Annulée");
      return [
        {
          label: "À préparer",
          value: String(live.filter((r) => r.status === "À préparer").length),
          tone: "warning",
        },
        {
          label: "En attente de paiement",
          value: eur(
            sum(
              live.filter((r) => r.payment_status === "En attente"),
              "total_ttc",
            ),
          ),
          tone: "warning",
        },
        {
          label: "Encaissé ce mois-ci",
          value: eur(
            sum(
              rows.filter((r) => r.payment_status === "Payé" && thisMonth(r.paid_on)),
              "total_ttc",
            ),
          ),
          tone: "success",
        },
        {
          label: "Factures à envoyer",
          value: String(rows.filter((r) => r.invoice_number && !r.invoice_sent_on).length),
        },
      ];
    },
    cols: (ctx) => [
      { key: "ref", label: "N°", render: (r) => txt(r.ref) },
      { key: "ordered_on", label: "Date", render: (r) => aday(r.ordered_on) },
      { key: "customer", label: "Cliente", render: (r) => custName(ctx, r.customer_id) },
      {
        key: "product",
        label: "Produit",
        render: (r) => {
          const extra = Array.isArray(r.lines) ? r.lines.length : 0;
          return `${prodName(ctx, r.product_id)}${num(r.quantity) > 1 ? ` ×${num(r.quantity)}` : ""}${extra ? ` + ${extra} article${extra > 1 ? "s" : ""}` : ""}`;
        },
      },
      { key: "total", label: "Total TTC", align: "right", render: (r) => money(r.total_ttc) },
      { key: "pay", label: "Paiement", render: (r) => badge(r.payment_status) },
      { key: "status", label: "Statut", render: (r) => badge(r.status) },
      {
        key: "inv",
        label: "Facture",
        render: (r) =>
          r.invoice_number ? `${txt(r.invoice_number)}${r.invoice_sent_on ? " ✓" : ""}` : "—",
      },
    ],
  },
  "/reservations-site": {
    table: "art_reservations",
    pole: "Ventes",
    title: "Précommandes & liste d'attente",
    addLabel: "Nouvelle réservation",
    description:
      "Ce qui arrive du site et du formulaire. Une précommande bloque du stock prévu tant qu'elle n'est pas annulée. Flèche : la transformer en commande (la cliente est créée ou retrouvée par son e-mail).",
    needs: ["art_products"],
    defaults: { kind: "Précommande", status: "Nouvelle", quantity: 1 },
    kpis: ({ rows }) => [
      {
        label: "Nouvelles",
        value: String(rows.filter((r) => r.status === "Nouvelle").length),
        tone: "warning",
      },
      {
        label: "Précommandes en cours",
        value: String(
          sum(
            rows.filter(
              (r) =>
                r.kind === "Précommande" &&
                ["Nouvelle", "Lien de paiement envoyé"].includes(String(r.status)),
            ),
            "quantity",
          ),
        ),
      },
      {
        label: "Liste d'attente",
        value: String(
          rows.filter((r) => r.kind === "Liste d'attente" && r.status !== "Annulée").length,
        ),
      },
    ],
    cols: (ctx) => [
      { key: "date", label: "Date", render: (r) => aday(r.created_at) },
      { key: "kind", label: "Type", render: (r) => txt(r.kind) },
      {
        key: "product",
        label: "Produit",
        render: (r) => `${prodName(ctx, r.product_id)}${r.quantity ? ` ×${num(r.quantity)}` : ""}`,
      },
      {
        key: "who",
        label: "Prénom",
        render: (r) => txt([r.first_name, r.last_name].filter(Boolean).join(" ")),
      },
      { key: "email", label: "E-mail", render: (r) => txt(r.email) },
      { key: "acc", label: "Accessoires", render: (r) => txt(r.accessories) },
      { key: "status", label: "Statut", render: (r) => badge(r.status) },
    ],
  },
  "/demandes-devis": {
    table: "art_quote_requests",
    pole: "Ventes",
    title: "Demandes de devis",
    addLabel: "Nouvelle demande",
    description:
      "Sur mesure et événements (mariages, cadeaux d'entreprise…). Arrivent du site ; vous suivez le devis et l'acompte ici.",
    defaults: { status: "Nouvelle", pieces: 1 },
    kpis: ({ rows }) => [
      {
        label: "Nouvelles",
        value: String(rows.filter((r) => r.status === "Nouvelle").length),
        tone: "warning",
      },
      {
        label: "Devis envoyés",
        value: eur(
          sum(
            rows.filter((r) => r.status === "Devis envoyé"),
            "quote_amount",
          ),
        ),
      },
      { label: "Acomptes reçus", value: eur(sum(rows, "deposit_received")), tone: "success" },
    ],
    cols: () => [
      { key: "date", label: "Reçue le", render: (r) => aday(r.created_at) },
      { key: "req", label: "Demande", render: (r) => txt(r.request) },
      { key: "occ", label: "Occasion", render: (r) => txt(r.occasion) },
      { key: "wish", label: "Pour le", render: (r) => aday(r.wished_on) },
      { key: "pieces", label: "Pièces", align: "right", render: (r) => txt(r.pieces) },
      { key: "who", label: "Prénom", render: (r) => txt(r.first_name) },
      { key: "amount", label: "Devis", align: "right", render: (r) => money(r.quote_amount) },
      { key: "status", label: "Statut", render: (r) => badge(r.status) },
    ],
  },
  "/clientes": {
    table: "art_customers",
    pole: "Ventes",
    title: "Clientes",
    addLabel: "Nouvelle cliente",
    description:
      "Votre fichier clientes. Le nombre de commandes et le CA payé se calculent depuis les commandes.",
    view: "art_customer_stats",
    defaults: { status: "Cliente" },
    kpis: ({ rows }) => [
      { label: "Clientes", value: String(rows.length) },
      {
        label: "Nouvelles ce mois-ci",
        value: String(rows.filter((r) => thisMonth(r.first_contact_on)).length),
      },
      {
        label: "Ont recommandé",
        value: String(rows.filter((r) => num(r.orders) > 1).length),
        tone: "success",
      },
    ],
    cols: () => [
      { key: "ref", label: "N°", render: (r) => txt(r.ref) },
      {
        key: "name",
        label: "Cliente",
        render: (r) => txt([r.first_name, r.last_name].filter(Boolean).join(" ")),
      },
      { key: "email", label: "E-mail", render: (r) => txt(r.email) },
      { key: "city", label: "Ville", render: (r) => txt(r.city) },
      { key: "channel", label: "Canal", render: (r) => txt(r.channel) },
      { key: "orders", label: "Commandes", align: "right", render: (r) => String(num(r.orders)) },
      { key: "paid", label: "CA payé", align: "right", render: (r) => money(r.paid_total) },
      { key: "last", label: "Dernière", render: (r) => aday(r.last_order_on) },
    ],
  },
  /* ───────────── Catalogue & fabrication ───────────── */
  "/catalogue": {
    table: "art_products",
    pole: "Catalogue & fabrication",
    title: "Catalogue",
    addLabel: "Nouveau produit",
    description:
      "Coffrets, produits et accessoires. Coût de revient (d'après la recette et vos prix d'achat), marge après prélèvements URSSAF, stock prêt à vendre et places de précommande se calculent tout seuls.",
    view: "art_product_overview",
    defaults: { kind: "Coffret", on_sale: true, launch_stock: 0 },
    kpis: ({ rows }) => [
      { label: "En vente", value: String(rows.filter((r) => r.on_sale !== false).length) },
      { label: "Prêts à vendre", value: String(sum(rows, "available")) },
      {
        label: "En stock bas",
        value: String(rows.filter((r) => r.low && r.on_sale !== false).length),
        tone: "warning",
      },
      {
        label: "Prix d'achat manquants",
        value: String(sum(rows, "missing_prices")),
        tone: sum(rows, "missing_prices") ? "danger" : "success",
      },
    ],
    cols: () => [
      { key: "ref", label: "Réf", render: (r) => txt(r.ref) },
      {
        key: "name",
        label: "Produit",
        render: (r) => `${txt(r.name)}${r.limited_edition ? " · édition limitée" : ""}`,
      },
      { key: "price", label: "Prix TTC", align: "right", render: (r) => money(r.price_ttc) },
      {
        key: "cost",
        label: "Coût",
        align: "right",
        render: (r) => `${money(r.unit_cost)}${num(r.missing_prices) ? " ⚠" : ""}`,
      },
      {
        key: "margin",
        label: "Marge nette",
        align: "right",
        render: (r) =>
          r.net_margin === null || r.net_margin === undefined
            ? "—"
            : `${eur(num(r.net_margin))} · ${pct(num(r.margin_rate), 1)}`,
      },
      { key: "ready", label: "Prêts", align: "right", render: (r) => String(num(r.ready)) },
      { key: "sold", label: "Vendus", align: "right", render: (r) => String(num(r.sold)) },
      {
        key: "avail",
        label: "Dispo",
        align: "right",
        render: (r) =>
          r.low ? <Status tone="warning">{num(r.available)}</Status> : String(num(r.available)),
      },
      {
        key: "book",
        label: "Précommandables",
        align: "right",
        render: (r) => String(num(r.bookable)),
      },
      {
        key: "goal",
        label: "Pour l'objectif",
        align: "right",
        render: (r) => (r.units_for_goal ? `${num(r.units_for_goal)} / mois` : "—"),
      },
      {
        key: "free",
        label: "Marge port offert",
        align: "right",
        render: (r) => money(r.margin_free_shipping),
      },
    ],
  },
  "/recettes": {
    table: "art_recipe_lines",
    pole: "Catalogue & fabrication",
    title: "Recettes & prix de revient",
    addLabel: "Ajouter une matière à une recette",
    description:
      "Ce qu'un exemplaire consomme (cire, parfum, mèche, emballage…). Sert au coût de revient du catalogue et au retrait automatique du stock quand un lot passe « prêt à vendre ».",
    needs: ["art_products", "art_materials", "art_material_stock"],
    defaults: { part: "Pièce principale" },
    cols: (ctx) => [
      { key: "product", label: "Produit", render: (r) => prodName(ctx, r.product_id) },
      { key: "part", label: "Partie", render: (r) => txt(r.part) },
      {
        key: "material",
        label: "Matière",
        render: (r) => txt(byId(ctx, "art_materials", r.material_id)?.name),
      },
      {
        key: "qty",
        label: "Quantité",
        align: "right",
        render: (r) =>
          `${num(r.quantity).toLocaleString("fr-FR")} ${txt(byId(ctx, "art_materials", r.material_id)?.unit)}`,
      },
      {
        key: "cost",
        label: "Coût",
        align: "right",
        render: (r) => {
          const u = byId(ctx, "art_material_stock", r.material_id)?.unit_cost;
          return u === null || u === undefined ? (
            <Status tone="danger">prix manquant</Status>
          ) : (
            eur(num(u) * num(r.quantity))
          );
        },
      },
    ],
  },
  "/fabrication": {
    table: "art_batches",
    pole: "Catalogue & fabrication",
    title: "Fabrication",
    addLabel: "Nouvelle coulée / nouveau lot",
    description:
      "Coulées, tests d'odeur et numéros de lot (attribués tout seuls). Cocher « Prêt à vendre » retire du stock les matières de la recette, une seule fois, et ajoute les exemplaires au catalogue.",
    needs: ["art_products"],
    defaults: { ready: false },
    kpis: ({ rows }) => [
      { label: "Lots", value: String(rows.length) },
      {
        label: "Exemplaires prêts",
        value: String(
          sum(
            rows.filter((r) => r.ready),
            "units",
          ),
        ),
        tone: "success",
      },
      {
        label: "En cure / à tester",
        value: String(
          sum(
            rows.filter((r) => !r.ready),
            "units",
          ),
        ),
        tone: "warning",
      },
    ],
    cols: (ctx) => [
      { key: "ref", label: "N° de lot", render: (r) => txt(r.ref) },
      { key: "made", label: "Fabriqué le", render: (r) => aday(r.made_on) },
      { key: "product", label: "Produit", render: (r) => prodName(ctx, r.product_id) },
      { key: "units", label: "Exemplaires", align: "right", render: (r) => String(num(r.units)) },
      {
        key: "cold",
        label: "Odeur froid",
        align: "right",
        render: (r) => (r.scent_cold ? `${num(r.scent_cold)}/5` : "—"),
      },
      {
        key: "hot",
        label: "Odeur allumée",
        align: "right",
        render: (r) => (r.scent_hot ? `${num(r.scent_hot)}/5` : "—"),
      },
      {
        key: "safe",
        label: "Sécurité",
        render: (r) => (r.safety_ok === true ? "OK" : r.safety_ok === false ? "—" : "—"),
      },
      {
        key: "ready",
        label: "Prêt à vendre",
        render: (r) =>
          r.ready ? (
            <Status tone="success">Oui · stock déduit {aday(r.stock_deducted_on)}</Status>
          ) : (
            <Status tone="warning">Non</Status>
          ),
      },
    ],
  },
  "/tests-qualite": {
    table: "art_quality_tests",
    pole: "Catalogue & fabrication",
    title: "Tests de combustion",
    addLabel: "Nouvel essai",
    description:
      "Essais de mèche : notez la largeur de cire fondue, la hauteur de flamme, la fumée et le champignon. Le diagnostic vous dit si la mèche est trop grosse ou trop petite. Un parfum qui ne se sent pas allumé ne part pas à la vente.",
    needs: ["art_products", "art_batches"],
    cols: (ctx) => [
      { key: "date", label: "Date", render: (r) => aday(r.tested_on) },
      { key: "lot", label: "Lot", render: (r) => txt(byId(ctx, "art_batches", r.batch_id)?.ref) },
      { key: "product", label: "Produit", render: (r) => prodName(ctx, r.product_id) },
      { key: "wick", label: "Mèche", render: (r) => txt(r.wick) },
      {
        key: "pool",
        label: "Fondu / Ø",
        align: "right",
        render: (r) => (r.melt_pool_cm ? `${num(r.melt_pool_cm)} / ${num(r.diameter_cm)} cm` : "—"),
      },
      {
        key: "flame",
        label: "Flamme",
        align: "right",
        render: (r) => (r.flame_cm ? `${num(r.flame_cm)} cm` : "—"),
      },
      {
        key: "diag",
        label: "Diagnostic",
        render: (r) => {
          const d = burnDiagnosis(r);
          return <Status tone={d.tone}>{d.text}</Status>;
        },
      },
      { key: "dec", label: "Décision", render: (r) => txt(r.decision) },
    ],
  },
  "/etiquettes-clp": {
    table: "art_labels",
    pole: "Catalogue & fabrication",
    title: "Étiquettes CLP",
    addLabel: "Nouvelle étiquette",
    description:
      "Une étiquette par pièce (bougie, fondant). Choisissez la fiche de sécurité du parfum au taux utilisé : le texte de l'étiquette (pictogrammes, mentions, allergènes, consignes, lot, vos coordonnées) se prépare tout seul. Icône document : voir et copier le texte.",
    needs: ["art_products", "art_sds"],
    defaults: { piece_kind: "Bougie" },
    kpis: ({ rows, refs }) => [
      { label: "Étiquettes", value: String(rows.length) },
      {
        label: "Sans fiche de sécurité",
        value: String(rows.filter((r) => !r.sds_id).length),
        tone: rows.some((r) => !r.sds_id) ? "danger" : "success",
      },
      {
        label: "Code UFI à obtenir",
        value: String(
          rows.filter((r) => !r.ufi && sdsNeedsUfi(refs.art_sds?.find((x) => x.id === r.sds_id)))
            .length,
        ),
        tone: "warning",
      },
      {
        label: "À relire avant impression",
        value: String(rows.filter((r) => !r.checked_on).length),
        tone: "warning",
      },
    ],
    cols: (ctx) => [
      { key: "piece", label: "Pièce", render: (r) => txt(r.piece) },
      { key: "kind", label: "Type", render: (r) => txt(r.piece_kind) },
      {
        key: "sds",
        label: "Fiche",
        render: (r) => {
          const f = byId(ctx, "art_sds", r.sds_id);
          return f ? txt(f.code) : <Status tone="danger">à choisir</Status>;
        },
      },
      {
        key: "drive",
        label: "Étiquette (Drive)",
        render: (r) => extLink(byId(ctx, "art_sds", r.sds_id)?.label_image_url, "voir l'image"),
      },
      {
        key: "class",
        label: "Classement",
        render: (r) => {
          const f = byId(ctx, "art_sds", r.sds_id);
          if (!f) return "—";
          return sdsNeedsUfi(f) ? (
            <Status tone="warning">{`${txt(f.pictograms)} · ${txt(f.signal_word)}`}</Status>
          ) : (
            <Status tone="info">Sans pictogramme</Status>
          );
        },
      },
      {
        key: "ufi",
        label: "UFI",
        render: (r) =>
          sdsNeedsUfi(byId(ctx, "art_sds", r.sds_id)) ? (
            r.ufi ? (
              txt(r.ufi)
            ) : (
              <Status tone="warning">à obtenir</Status>
            )
          ) : (
            "—"
          ),
      },
      { key: "lot", label: "Lot", render: (r) => txt(r.lot) },
      {
        key: "checked",
        label: "Relue",
        render: (r) =>
          r.checked_on ? (
            <Status tone="success">{`relue le ${aday(r.checked_on)}`}</Status>
          ) : (
            <Status tone="warning">à relire</Status>
          ),
      },
    ],
  },
  "/retractations": {
    table: "art_withdrawals",
    needs: ["art_orders"],
    pole: "Ventes",
    title: "Rétractations",
    addLabel: "Saisir une rétractation",
    description:
      "Demandes de rétractation reçues en ligne (bouton « Me rétracter » de votre site). La cliente reçoit un accusé de réception tout de suite. Au retour du colis : notez l'état du produit (photos à l'appui) et la retenue éventuelle, puis « Préparer l'avoir ». Remboursement sous 14 jours.",
    defaults: { status: "Reçue" },
    kpis: ({ rows }) => [
      {
        label: "À traiter",
        value: String(
          rows.filter((r) => r.status === "Reçue" || r.status === "Produit retourné").length,
        ),
        tone: "warning",
      },
      { label: "Remboursées", value: String(rows.filter((r) => r.status === "Remboursée").length) },
    ],
    cols: () => [
      { key: "ref", label: "Réf.", render: (r) => txt(r.ref) },
      {
        key: "date",
        label: "Reçue le",
        render: (r) => aday(String(r.created_at ?? "").slice(0, 10)),
      },
      {
        key: "who",
        label: "Cliente",
        render: (r) => txt([r.first_name, r.last_name].filter(Boolean).join(" ") || r.email),
      },
      { key: "order", label: "Commande", render: (r) => txt(r.order_ref) },
      { key: "items", label: "Produits", render: (r) => txt(r.items) },
      {
        key: "limit",
        label: "Rembourser avant",
        render: (r) => {
          const d = new Date(String(r.created_at ?? ""));
          if (Number.isNaN(d.getTime())) return "—";
          d.setDate(d.getDate() + 14);
          return aday(d.toISOString().slice(0, 10));
        },
      },
      { key: "state", label: "État au retour", render: (r) => txt(r.return_state) },
      {
        key: "ded",
        label: "Retenue",
        align: "right",
        render: (r) => (num(r.deduction) > 0 ? money(r.deduction) : "—"),
      },
      {
        key: "ack",
        label: "Accusé envoyé",
        render: (r) => (r.ack_sent_at ? "oui" : <Status tone="warning">non</Status>),
      },
      { key: "status", label: "Statut", render: (r) => badge(r.status) },
    ],
  },
  "/mes-creations": {
    table: "art_pieces",
    pole: "Catalogue & fabrication",
    title: "Mes bougies & fondants",
    addLabel: "Nouvelle création",
    description:
      "Chaque bougie et chaque fondant de vos coffrets : son nom, son odeur, son moule. Notez le volume d'eau du moule : le calculateur et les étiquettes s'en servent.",
    needs: ["art_products", "art_materials", "art_sds"],
    defaults: { kind: "Bougie", per_box: 1, on_sale: true },
    kpis: ({ rows }) => [
      { label: "Bougies", value: String(rows.filter((r) => r.kind === "Bougie").length) },
      { label: "Fondants", value: String(rows.filter((r) => r.kind === "Fondant").length) },
      {
        label: "Moule à préciser",
        value: String(
          rows.filter(
            (r) => !r.mold || /préciser/.test(String(r.mold)) || (!r.mold_volume_ml && !r.weight_g),
          ).length,
        ),
        tone: "warning",
      },
    ],
    cols: (ctx) => [
      { key: "kind", label: "Type", render: (r) => txt(r.kind) },
      { key: "name", label: "Nom", render: (r) => txt(r.name) },
      { key: "box", label: "Coffret", render: (r) => prodName(ctx, r.product_id) },
      { key: "scent", label: "Odeur", render: (r) => txt(r.scent) },
      {
        key: "rate",
        label: "Parfum",
        align: "right",
        render: (r) => (r.scent_rate ? `${num(r.scent_rate)} %` : "—"),
      },
      {
        key: "mold",
        label: "Moule",
        render: (r) =>
          !r.mold || /préciser/.test(String(r.mold)) ? (
            <Status tone="warning">à préciser</Status>
          ) : (
            txt(r.mold)
          ),
      },
      {
        key: "w",
        label: "Poids",
        align: "right",
        render: (r) => (r.weight_g ? `${num(r.weight_g)} g` : "—"),
      },
      {
        key: "vol",
        label: "Volume",
        align: "right",
        render: (r) => (r.mold_volume_ml ? `${num(r.mold_volume_ml)} ml` : "—"),
      },
      {
        key: "per",
        label: "Par coffret",
        align: "right",
        render: (r) => String(num(r.per_box) || 1),
      },
    ],
  },
  "/fiches-securite": {
    table: "art_sds",
    pole: "Catalogue & fabrication",
    title: "Fiches de sécurité des parfums",
    addLabel: "Nouvelle fiche",
    description:
      "Rubrique 2.2 des fiches de données de sécurité (FDS) de vos parfums, une fiche par parfum et par taux dans la cire. Les étiquettes CLP s'en servent.",
    needs: ["art_materials"],
    kpis: ({ rows }) => [
      { label: "Fiches", value: String(rows.length) },
      {
        label: "Avec pictogramme (UFI)",
        value: String(rows.filter((r) => sdsNeedsUfi(r)).length),
        tone: "warning",
      },
    ],
    cols: () => [
      { key: "code", label: "ID", render: (r) => txt(r.code) },
      { key: "scent", label: "Parfum", render: (r) => txt(r.scent) },
      { key: "rate", label: "Taux", render: (r) => txt(r.rate) },
      { key: "sup", label: "Fournisseur", render: (r) => txt(r.supplier) },
      { key: "pict", label: "Pictogrammes", render: (r) => txt(r.pictograms) },
      {
        key: "h",
        label: "Mentions H",
        render: (r) =>
          txt(
            String(r.hazard_statements ?? "")
              .match(/H\d{3}/g)
              ?.join(", "),
          ),
      },
      { key: "class", label: "Classement", render: (r) => txt(r.classification) },
      { key: "img", label: "Étiquette", render: (r) => extLink(r.label_image_url, "image") },
      { key: "file", label: "Fiche", render: (r) => extLink(r.file_url, "fichier") },
    ],
  },
  /* ───────────── Stock ───────────── */
  "/matieres": {
    table: "art_materials",
    pole: "Stock",
    title: "Matières",
    addLabel: "Nouvelle matière",
    description:
      "Cire, parfums, mèches, colorants, emballages… Le stock restant et le coût par unité (prix moyen payé, port compris) se calculent depuis les mouvements de stock.",
    view: "art_material_stock",
    defaults: { category: "Autre", unit: "g" },
    kpis: ({ rows }) => [
      { label: "Matières", value: String(rows.length) },
      {
        label: "À racheter",
        value: String(rows.filter((r) => r.low).length),
        tone: rows.some((r) => r.low) ? "danger" : "success",
      },
      {
        label: "Prix d'achat manquants",
        value: String(rows.filter((r) => r.unit_cost === null || r.unit_cost === undefined).length),
        tone: "warning",
      },
      { label: "Payé au total", value: eur(sum(rows, "paid_total")) },
    ],
    cols: () => [
      { key: "ref", label: "Réf", render: (r) => txt(r.ref) },
      { key: "name", label: "Matière", render: (r) => txt(r.name) },
      { key: "cat", label: "Catégorie", render: (r) => txt(r.category) },
      { key: "sup", label: "Fournisseur", render: (r) => txt(r.supplier) },
      {
        key: "left",
        label: "Stock restant",
        align: "right",
        render: (r) =>
          r.low ? (
            <Status tone="danger">{`${num(r.remaining).toLocaleString("fr-FR")} ${txt(r.unit)}`}</Status>
          ) : (
            `${num(r.remaining).toLocaleString("fr-FR")} ${txt(r.unit)}`
          ),
      },
      {
        key: "used",
        label: "Utilisé",
        align: "right",
        render: (r) => `${num(r.used).toLocaleString("fr-FR")} ${txt(r.unit)}`,
      },
      {
        key: "cost",
        label: "Coût / unité",
        align: "right",
        render: (r) =>
          r.unit_cost === null || r.unit_cost === undefined ? (
            <Status tone="warning">manquant</Status>
          ) : (
            `${num(r.unit_cost).toLocaleString("fr-FR", { maximumFractionDigits: 4 })} €`
          ),
      },
    ],
  },
  "/mouvements-stock": {
    table: "art_stock_moves",
    pole: "Stock",
    title: "Mouvements de stock",
    addLabel: "Nouvel achat ou mouvement",
    description:
      "Achats (Entrée, avec le prix payé), utilisations et ajustements. Les sorties des lots « prêts à vendre » sont ajoutées toutes seules.",
    needs: ["art_materials"],
    defaults: { kind: "Entrée" },
    kpis: ({ rows }) => [
      { label: "Mouvements", value: String(rows.length) },
      {
        label: "Achats ce mois-ci",
        value: eur(
          sum(
            rows.filter((r) => r.kind === "Entrée" && thisMonth(r.moved_on)),
            "paid",
          ),
        ),
      },
      { label: "Sorties automatiques", value: String(rows.filter((r) => r.batch_id).length) },
    ],
    cols: (ctx) => [
      { key: "date", label: "Date", render: (r) => aday(r.moved_on) },
      {
        key: "mat",
        label: "Matière",
        render: (r) => txt(byId(ctx, "art_materials", r.material_id)?.name),
      },
      {
        key: "kind",
        label: "Type",
        render: (r) => (
          <Status
            tone={
              String(r.kind).startsWith("Entrée") || String(r.kind).endsWith("+")
                ? "success"
                : "warning"
            }
          >
            {txt(r.kind)}
          </Status>
        ),
      },
      {
        key: "qty",
        label: "Quantité",
        align: "right",
        render: (r) =>
          `${num(r.quantity).toLocaleString("fr-FR")} ${txt(byId(ctx, "art_materials", r.material_id)?.unit)}`,
      },
      { key: "paid", label: "Payé", align: "right", render: (r) => money(r.paid) },
      { key: "why", label: "Motif / lot", render: (r) => txt(r.reason) },
    ],
  },
  /* ───────────── Argent ───────────── */
  "/depenses": {
    table: "art_expenses",
    needs: ["art_materials"],
    pole: "Argent",
    title: "Dépenses",
    addLabel: "Nouvelle dépense",
    description:
      "Registre des achats. « Lire un ticket » : prenez la photo, l'IA remplit la dépense et fait entrer les matières reconnues dans le stock, avec leur prix. Le résultat du mois et le prix de revient se mettent à jour tout seuls.",
    defaults: { category: "Matières premières" },
    kpis: ({ rows }) => [
      {
        label: "Ce mois-ci",
        value: eur(
          sum(
            rows.filter((r) => thisMonth(r.spent_on)),
            "amount_ttc",
          ),
        ),
      },
      { label: "Depuis le début", value: eur(sum(rows, "amount_ttc")) },
      {
        label: "Justificatifs à ranger",
        value: String(rows.filter((r) => !r.receipt_filed).length),
        tone: rows.some((r) => !r.receipt_filed) ? "warning" : "success",
      },
    ],
    cols: () => [
      { key: "date", label: "Date", render: (r) => aday(r.spent_on) },
      { key: "sup", label: "Fournisseur", render: (r) => txt(r.supplier) },
      { key: "cat", label: "Catégorie", render: (r) => txt(r.category) },
      { key: "desc", label: "Description", render: (r) => txt(r.description) },
      { key: "amount", label: "Montant TTC", align: "right", render: (r) => money(r.amount_ttc) },
      {
        key: "filed",
        label: "Justificatif",
        render: (r) =>
          r.receipt_url ? (
            <a className="underline" href={String(r.receipt_url)} target="_blank" rel="noreferrer">
              {r.receipt_filed ? "Rangé · voir" : "Voir"}
            </a>
          ) : r.receipt_filed ? (
            "Rangé"
          ) : (
            <Status tone="warning">À ranger</Status>
          ),
      },
    ],
  },
  "/charges-fixes": {
    table: "art_fixed_costs",
    pole: "Argent",
    title: "Charges fixes",
    addLabel: "Nouvelle charge",
    description: "Abonnements, assurance, banque… ramenés au mois.",
    defaults: { frequency: "Mensuelle", active: true },
    kpis: ({ rows }) => [
      {
        label: "Par mois",
        value: eur(
          sum(
            rows.filter((r) => r.active !== false),
            "monthly",
          ),
        ),
      },
    ],
    cols: () => [
      { key: "name", label: "Charge", render: (r) => txt(r.name) },
      { key: "sup", label: "Fournisseur", render: (r) => txt(r.supplier) },
      { key: "amount", label: "Montant", align: "right", render: (r) => money(r.amount) },
      { key: "freq", label: "Fréquence", render: (r) => txt(r.frequency) },
      { key: "monthly", label: "Par mois", align: "right", render: (r) => money(r.monthly) },
      { key: "active", label: "Active", render: (r) => (r.active === false ? "Non" : "Oui") },
      { key: "notes", label: "Notes", render: (r) => txt(r.notes) },
    ],
  },
  /* ───────────── Communication ───────────── */
  "/reseaux-sociaux": {
    table: "art_posts",
    pole: "Communication",
    title: "Réseaux sociaux",
    addLabel: "Nouvelle publication",
    description:
      "Calendrier des publications Instagram et TikTok, puis leurs statistiques. Le taux d'engagement se calcule tout seul.",
    needs: ["art_products"],
    defaults: { network: "Instagram et TikTok", status: "Idée", planned_at: "20:30" },
    kpis: ({ rows }) => {
      const pub = rows.filter((r) => r.status === "Publiée");
      const eng = pub.filter((r) => r.engagement !== null && r.engagement !== undefined);
      return [
        {
          label: "Prévues (7 jours)",
          value: String(
            rows.filter(
              (r) =>
                String(r.planned_on) >= today() &&
                String(r.planned_on) <=
                  new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) &&
                r.status !== "Annulée",
            ).length,
          ),
        },
        { label: "Publiées", value: String(pub.length) },
        { label: "Vues", value: sum(pub, "views").toLocaleString("fr-FR") },
        {
          label: "Engagement moyen",
          value: eng.length ? pct(sum(eng, "engagement") / eng.length, 1) : "—",
        },
      ];
    },
    cols: (ctx) => [
      {
        key: "date",
        label: "Date",
        render: (r) =>
          `${aday(r.planned_on)}${r.planned_at ? ` ${String(r.planned_at).slice(0, 5)}` : ""}`,
      },
      { key: "net", label: "Réseau", render: (r) => txt(r.network) },
      { key: "fmt", label: "Format", render: (r) => txt(r.format) },
      {
        key: "prod",
        label: "Produit",
        render: (r) => (r.product_id ? prodName(ctx, r.product_id) : "—"),
      },
      { key: "hook", label: "Accroche", render: (r) => txt(r.hook) },
      { key: "status", label: "Statut", render: (r) => badge(r.status) },
      { key: "views", label: "Vues", align: "right", render: (r) => txt(r.views) },
      {
        key: "eng",
        label: "Engagement",
        align: "right",
        render: (r) =>
          r.engagement === null || r.engagement === undefined ? "—" : pct(num(r.engagement), 1),
      },
    ],
  },
  "/abonnes": {
    table: "art_followers",
    pole: "Communication",
    title: "Abonnés",
    addLabel: "Nouveau relevé",
    description:
      "Notez vos abonnés une fois par semaine, le même jour : le gain se calcule d'un relevé à l'autre.",
    defaults: {},
    kpis: ({ rows }) => {
      const [a, b] = rows;
      return [
        { label: "Instagram", value: a ? String(num(a.instagram)) : "—" },
        { label: "TikTok", value: a ? String(num(a.tiktok)) : "—" },
        {
          label: "Gain depuis le relevé précédent",
          value:
            a && b
              ? `${num(a.instagram) - num(b.instagram) >= 0 ? "+" : ""}${num(a.instagram) - num(b.instagram)} / ${num(a.tiktok) - num(b.tiktok) >= 0 ? "+" : ""}${num(a.tiktok) - num(b.tiktok)}`
              : "—",
        },
      ];
    },
    cols: ({ rows }) => [
      { key: "date", label: "Date du relevé", render: (r) => aday(r.noted_on) },
      { key: "ig", label: "Instagram", align: "right", render: (r) => txt(r.instagram) },
      { key: "tt", label: "TikTok", align: "right", render: (r) => txt(r.tiktok) },
      {
        key: "gain",
        label: "Gain IG / TikTok",
        align: "right",
        render: (r) => {
          const i = rows.indexOf(r);
          const p = rows[i + 1];
          return p
            ? `${num(r.instagram) - num(p.instagram)} / ${num(r.tiktok) - num(p.tiktok)}`
            : "—";
        },
      },
      { key: "notes", label: "Notes", render: (r) => txt(r.notes) },
    ],
  },
  "/publicites": {
    table: "art_ads",
    pole: "Communication",
    title: "Publicités",
    addLabel: "Nouvelle campagne",
    description:
      "Campagnes, budget et rentabilité : taux de clic, coût par commande et retour (CA ÷ dépensé) se calculent tout seuls.",
    needs: ["art_products"],
    defaults: { status: "Idée" },
    kpis: ({ rows }) => [
      { label: "En cours", value: String(rows.filter((r) => r.status === "En cours").length) },
      { label: "Dépensé", value: eur(sum(rows, "spent")) },
      { label: "CA obtenu", value: eur(sum(rows, "revenue")) },
      {
        label: "Retour",
        value: sum(rows, "spent")
          ? `${(sum(rows, "revenue") / sum(rows, "spent")).toFixed(2).replace(".", ",")} ×`
          : "—",
      },
    ],
    cols: () => [
      { key: "name", label: "Campagne", render: (r) => txt(r.name) },
      { key: "pf", label: "Plateforme", render: (r) => txt(r.platform) },
      { key: "dates", label: "Dates", render: (r) => `${aday(r.starts_on)} → ${aday(r.ends_on)}` },
      { key: "spent", label: "Dépensé", align: "right", render: (r) => money(r.spent) },
      {
        key: "ctr",
        label: "Taux de clic",
        align: "right",
        render: (r) => (r.ctr === null || r.ctr === undefined ? "—" : pct(num(r.ctr), 2)),
      },
      {
        key: "cpo",
        label: "Coût / commande",
        align: "right",
        render: (r) => money(r.cost_per_order),
      },
      {
        key: "roas",
        label: "Retour",
        align: "right",
        render: (r) =>
          r.roas === null || r.roas === undefined
            ? "—"
            : `${num(r.roas).toFixed(2).replace(".", ",")} ×`,
      },
      { key: "status", label: "Statut", render: (r) => badge(r.status) },
    ],
  },
  /* ───────────── Organisation ───────────── */
  "/a-faire": {
    table: "art_tasks",
    pole: "Organisation",
    title: "À faire",
    addLabel: "Nouvelle tâche",
    description:
      "Vos tâches. « Fait » note la date tout seul ; les tâches proches ou en retard remontent dans le tableau de bord et le résumé du matin.",
    defaults: { priority: "Normale", status: "À faire" },
    filter: (r) => r.status !== "Abandonné",
    kpis: ({ rows }) => [
      {
        label: "Ouvertes",
        value: String(rows.filter((r) => !["Fait", "Abandonné"].includes(String(r.status))).length),
      },
      {
        label: "En retard",
        value: String(
          rows.filter(
            (r) =>
              !["Fait", "Abandonné"].includes(String(r.status)) &&
              r.due_on &&
              String(r.due_on) < today(),
          ).length,
        ),
        tone: "danger",
      },
      {
        label: "Priorité haute",
        value: String(
          rows.filter(
            (r) => r.priority === "Haute" && !["Fait", "Abandonné"].includes(String(r.status)),
          ).length,
        ),
        tone: "warning",
      },
    ],
    cols: () => [
      { key: "title", label: "Tâche", render: (r) => txt(r.title) },
      { key: "cat", label: "Catégorie", render: (r) => txt(r.category) },
      { key: "due", label: "Échéance", render: (r) => aday(r.due_on) },
      {
        key: "prio",
        label: "Priorité",
        render: (r) => (
          <Status
            tone={r.priority === "Haute" ? "danger" : r.priority === "Basse" ? "neutral" : "info"}
          >
            {txt(r.priority)}
          </Status>
        ),
      },
      { key: "status", label: "Statut", render: (r) => badge(r.status) },
      { key: "done", label: "Fait le", render: (r) => aday(r.done_on) },
    ],
  },
  "/points-etape": {
    table: "art_milestones",
    pole: "Organisation",
    title: "Points d'étape",
    addLabel: "Nouveau point d'étape",
    description:
      "Vos rendez-vous avec vous-même pour décider sans vous mentir : « au 3e mois, si j'ai vendu au moins 30 coffrets, je continue ; sinon je change de prix ou de produit ». Le logiciel compte les ventes et vous dit, à chaque date, si l'objectif est atteint (tableau de bord « Mon mois »).",
    cols: () => [
      { key: "label", label: "Étape", render: (r) => txt(r.label) },
      { key: "due", label: "Date", render: (r) => aday(r.due_on) },
      { key: "target", label: "Visé (cumul)", align: "right", render: (r) => txt(r.target_units) },
      { key: "decision", label: "Décision prévue", render: (r) => txt(r.decision) },
    ],
  },
};

/* ───────────── Composants ───────────── */

function formValue(f: ArtField, row: ArtRow | null): string {
  const v = acol(row, f.key);
  if (v === null || v === undefined) return f.key.endsWith("_on") && f.required ? today() : "";
  if (f.kind === "percent") return String(Math.round(num(v) * 10000) / 100);
  if (f.kind === "time") return String(v).slice(0, 5);
  return String(v);
}

function FieldInput({ f, row, refs }: { f: ArtField; row: ArtRow | null; refs: ArtRefs }) {
  const id = `art-${f.key}`;
  const common = {
    id,
    name: f.key,
    defaultValue: formValue(f, row),
    required: Boolean(f.required) && f.kind !== "bool",
  };
  let input: ReactNode;
  if (f.kind === "textarea") input = <Textarea {...common} rows={3} />;
  else if (f.kind === "select" || f.kind === "score")
    input = (
      <select {...common} className="native-select w-full">
        {!f.required && <option value="">—</option>}
        {(f.kind === "score" ? ["1", "2", "3", "4", "5"] : (f.options ?? [])).map((o) => (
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
            {f.ref!.label(r)}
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
        defaultChecked={acol(row, f.key) === true}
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
            : f.kind === "time"
              ? "time"
              : ["number", "decimal", "money", "percent"].includes(f.kind)
                ? "number"
                : f.key === "email"
                  ? "email"
                  : "text"
        }
        step={f.kind === "number" ? "1" : f.kind === "decimal" ? "0.001" : "0.01"}
        min={
          ["number", "decimal", "money", "percent"].includes(f.kind) && f.key !== "followers_gained"
            ? 0
            : undefined
        }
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

/** Charge plusieurs tables ou vues de l'entreprise d'un coup. */
export function useArtRefs(companyId: string, names: readonly (ArtTable | ArtView)[]) {
  const list = useServerFn(listArt),
    view = useServerFn(listArtView);
  return useQuery({
    queryKey: ["art-refs", companyId, ...names],
    queryFn: async () =>
      Object.fromEntries(
        await Promise.all(
          names.map(
            async (t) =>
              [
                t,
                t.startsWith("art_") &&
                [
                  "art_material_stock",
                  "art_product_overview",
                  "art_customer_stats",
                  "art_receipts_book",
                  "art_monthly",
                ].includes(t)
                  ? await view({ data: { view: t as ArtView, companyId } })
                  : await list({ data: { table: t as ArtTable, companyId } }),
              ] as const,
          ),
        ),
      ) as ArtRefs,
    enabled: names.length > 0,
  });
}

export function ArtisanModule({ company, path }: { company: Company; path: string }) {
  const def = ART_MODULES[path]!;
  const list = useServerFn(listArt),
    save = useServerFn(saveArt),
    remove = useServerFn(deleteArt),
    readSettings = useServerFn(getArtSettings),
    mailInvoice = useServerFn(sendArtInvoiceFn),
    convert = useServerFn(convertReservation),
    quoteFrom = useServerFn(createQuoteFromRequest),
    payLink = useServerFn(artOrderPaymentLink),
    genLabels = useServerFn(generateArtLabels),
    creditNote = useServerFn(createCreditNote),
    refundRet = useServerFn(refundWithdrawal);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const main = useQuery({
    queryKey: ["art", company.id, def.table],
    queryFn: () => list({ data: { table: def.table, companyId: company.id } }),
  });
  const needs = useMemo(
    () => [...new Set([...(def.needs ?? []), ...(def.view ? [def.view] : [])])],
    [def],
  );
  const extra = useArtRefs(company.id, needs);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<ArtRow | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [labelView, setLabelView] = useState<ArtRow | null>(null);
  const [orderView, setOrderView] = useState<ArtRow | null>(null);
  const settingsQ = useQuery({
    queryKey: ["art-settings", company.id],
    queryFn: () => readSettings({ data: { companyId: company.id } }),
    enabled: def.table === "art_labels",
  });
  const all = useMemo(() => {
    const base = main.data ?? [];
    if (!def.view) return base;
    const v = new Map((extra.data?.[def.view] ?? []).map((r) => [r.id, r]));
    return base.map((r) => ({ ...v.get(r.id), ...r }) as ArtRow);
  }, [main.data, extra.data, def.view]);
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
      qc.invalidateQueries({ queryKey: ["art", company.id] }),
      qc.invalidateQueries({ queryKey: ["art-refs", company.id] }),
    ]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      values: Record<string, unknown> = {};
    for (const f of ART_FIELDS[def.table])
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
        [
          def.table === "art_orders" && row.invoice_number
            ? `Enregistré : ${txt(row.ref)} · facture ${txt(row.invoice_number)}.`
            : def.table === "art_batches" && row.ready
              ? `Lot ${txt(row.ref)} prêt à vendre : matières retirées du stock.`
              : "Enregistré.",
          typeof row["_mailed"] === "string" ? String(row["_mailed"]) : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      setEditing(undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  }
  async function del(r: ArtRow) {
    if (!window.confirm("Supprimer cette ligne ? Cette action est définitive.")) return;
    try {
      await remove({ data: { table: def.table, companyId: company.id, id: r.id } });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Suppression impossible");
    }
  }
  async function run(key: string, fn: () => Promise<string>) {
    setWorking(key);
    setError("");
    try {
      setNotice(await fn());
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action impossible");
    } finally {
      setWorking("");
    }
  }
  async function invoicePdf(r: ArtRow) {
    await run(`pdf-${r.id}`, async () => {
      const [{ buildArtInvoicePdf }, settings] = await Promise.all([
        import("@/lib/artisan-pdf"),
        readSettings({ data: { companyId: company.id } }),
      ]);
      const c = company as unknown as Record<string, string>;
      const bytes = await buildArtInvoicePdf({
        company: {
          name: company.name,
          address: c["address"] ?? "",
          siret: c["siret"] ?? "",
          email: c["email"] ?? "",
          phone: c["phone"] ?? "",
          owner_name: c["sender_name"] ?? "",
        },
        settings,
        order: r,
        product: byId(ctx, "art_products", r.product_id),
        customer: byId(ctx, "art_customers", r.customer_id),
      });
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `Facture ${String(r.invoice_number)}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return `Facture ${txt(r.invoice_number)} téléchargée.`;
    });
  }
  function fillByVoice(table: ArtTable, t: string) {
    const form = document.querySelector<HTMLFormElement>("form[data-art-form]");
    if (!form) return;
    const set = (k: string, v: string | number | null | undefined) => {
      const el = form.elements.namedItem(k) as HTMLInputElement | HTMLSelectElement | null;
      if (el && v !== null && v !== undefined && String(v) !== "") el.value = String(v);
    };
    if (table === "art_customers") {
      const c = parseVoiceCustomer(t);
      (Object.keys(c) as (keyof typeof c)[]).forEach((k) => set(k, c[k]));
    } else if (table === "art_orders") {
      const o = parseVoiceOrder(t, ctx.refs.art_products ?? [], ctx.refs.art_customers ?? []);
      set("product_id", o.product_id);
      set("customer_id", o.customer_id);
      set("quantity", o.quantity);
      if (!o.product_id && !o.customer_id) set("notes", t);
    } else if (table === "art_quote_requests") {
      const c = parseVoiceCustomer(t);
      set("first_name", c.first_name);
      set("email", c.email);
      const n = /(\d+)\s*(pi[eè]ces?|bougies?|fondants?|coffrets?|invit)/i.exec(t);
      if (n) set("pieces", n[1]);
      const occ =
        /(mariage|bapt[eê]me|anniversaire|naissance|entreprise|no[eë]l|f[eê]te des m[eè]res|saint[- ]valentin)/i.exec(
          t,
        );
      if (occ) set("occasion", occ[1]);
      set("idea", t);
    }
    setNotice("Champs remplis à partir de votre dictée : vérifiez avant d'enregistrer.");
  }
  const actionCol: Col<ArtRow> = {
    key: "_a",
    label: "",
    render: (r) => (
      // Les boutons d'action n'ouvrent pas le récapitulatif de la ligne.
      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        {def.table === "art_withdrawals" && (
          <Button
            size="sm"
            variant="ghost"
            title={
              r.credit_document_id
                ? "Ouvrir l'avoir"
                : "Préparer l'avoir de remboursement (total − retenue)"
            }
            aria-label="Préparer l'avoir de remboursement"
            disabled={working !== ""}
            onClick={() =>
              void run(`ret-${r.id}`, async () => {
                const d = await refundRet({ data: { companyId: company.id, withdrawalId: r.id } });
                void navigate({ to: "/devis-factures", search: { doc: d.id } as never });
                return "Avoir prêt : vérifiez-le, émettez-le, remboursez la cliente puis marquez-le « Remboursé ».";
              })
            }
          >
            <Undo2 />
          </Button>
        )}
        {def.table === "art_orders" && r.invoice_number && (
          <>
            <Button
              size="sm"
              variant="ghost"
              title="Facture PDF"
              aria-label="Facture PDF"
              disabled={working !== ""}
              onClick={() => void invoicePdf(r)}
            >
              <FileDown />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              title={
                r.invoice_sent_on
                  ? "Renvoyer la facture par e-mail"
                  : "Envoyer la facture par e-mail"
              }
              aria-label="Envoyer la facture"
              disabled={working !== ""}
              onClick={() =>
                void run(`mail-${r.id}`, async () => {
                  const x = await mailInvoice({ data: { companyId: company.id, orderId: r.id } });
                  return `Facture ${x.invoice} envoyée à ${x.email}.`;
                })
              }
            >
              <Mail className={working === `mail-${r.id}` ? "animate-pulse" : ""} />
            </Button>
          </>
        )}
        {def.table === "art_orders" && r.invoice_number && (
          <Button
            size="sm"
            variant="ghost"
            title="Faire un avoir (annulation ou remboursement)"
            aria-label="Faire un avoir"
            disabled={working !== ""}
            onClick={() =>
              void run(`av-${r.id}`, async () => {
                const d = await creditNote({ data: { companyId: company.id, orderId: r.id } });
                void navigate({ to: "/devis-factures", search: { doc: d.id } as never });
                return "Avoir préparé dans Devis & factures : vérifiez le montant puis émettez-le.";
              })
            }
          >
            <Undo2 />
          </Button>
        )}
        {def.table === "art_orders" && r.payment_status !== "Payé" && num(r.total_ttc) > 0 && (
          <Button
            size="sm"
            variant="ghost"
            title="Lien de paiement par carte (Stripe) : copié, à envoyer à la cliente"
            aria-label="Lien de paiement par carte"
            disabled={working !== ""}
            onClick={() =>
              void run(`pay-${r.id}`, async () => {
                const x = await payLink({
                  data: { companyId: company.id, orderId: r.id, origin: window.location.origin },
                });
                await navigator.clipboard?.writeText(x.url).catch(() => undefined);
                return `Lien de paiement copié : collez-le dans votre message à la cliente. La commande passera « Payé » toute seule. ${x.url}`;
              })
            }
          >
            <CreditCard />
          </Button>
        )}
        {def.table === "art_quote_requests" &&
          !["Refusée", "Annulée"].includes(String(r.status)) && (
            <Button
              size="sm"
              variant="ghost"
              title="Créer le devis"
              aria-label="Créer le devis"
              disabled={working !== ""}
              onClick={() =>
                void run(`quote-${r.id}`, async () => {
                  const d = await quoteFrom({ data: { companyId: company.id, requestId: r.id } });
                  void navigate({ to: "/devis-factures", search: { doc: d.id } as never });
                  return `Devis ${txt(d.ref)} prêt : complétez les prix puis envoyez-le.`;
                })
              }
            >
              <FilePlus2 />
            </Button>
          )}
        {def.table === "art_labels" && (
          <Button
            size="sm"
            variant="ghost"
            title="Voir le texte de l'étiquette"
            aria-label="Voir le texte de l'étiquette"
            onClick={() => setLabelView(r)}
          >
            <FileText />
          </Button>
        )}
        {def.table === "art_labels" && !r.checked_on && (
          <Button
            size="sm"
            variant="ghost"
            title="J'ai relu cette étiquette avec la fiche du fournisseur"
            aria-label="Marquer l'étiquette comme relue"
            disabled={working !== ""}
            onClick={() =>
              void run(`chk-${r.id}`, async () => {
                await save({
                  data: {
                    table: "art_labels",
                    companyId: company.id,
                    id: r.id,
                    values: { checked_on: today() },
                  },
                });
                return `Étiquette « ${txt(r.piece)} » marquée relue.`;
              })
            }
          >
            <CheckCircle2 />
          </Button>
        )}
        {def.table === "art_reservations" &&
          r.kind === "Précommande" &&
          !r.order_id &&
          r.status !== "Annulée" && (
            <Button
              size="sm"
              variant="ghost"
              title="Transformer en commande"
              aria-label="Transformer en commande"
              disabled={working !== ""}
              onClick={() =>
                void run(`conv-${r.id}`, async () => {
                  const o = await convert({ data: { companyId: company.id, reservationId: r.id } });
                  return `Commande ${txt(o.ref)} créée (voir Commandes). Mettez « Payé » à réception du paiement.`;
                })
              }
            >
              <ArrowRightLeft />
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
        <Button size="sm" variant="ghost" aria-label="Supprimer" onClick={() => void del(r)}>
          <Trash2 />
        </Button>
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
          <div className="flex flex-wrap gap-2">
            {def.table === "art_expenses" && (
              <ArtExpenseScan company={company} materials={ctx.refs.art_materials ?? []} />
            )}
            {def.table === "art_labels" && (
              <Button
                variant="outline"
                disabled={working !== ""}
                onClick={() =>
                  void run("gen-labels", async () => {
                    const x = await genLabels({ data: { companyId: company.id } });
                    return x.added || x.lots
                      ? `${x.added} étiquette${x.added > 1 ? "s" : ""} créée${x.added > 1 ? "s" : ""} depuis « Mes bougies & fondants », ${x.lots} n° de lot ajouté${x.lots > 1 ? "s" : ""}.${x.noSds ? ` ${x.noSds} sans fiche de sécurité : reliez-la dans Mes bougies & fondants.` : ""}`
                      : "Tout est à jour : chaque bougie et chaque fondant a déjà son étiquette.";
                  })
                }
              >
                <Sparkles /> Remplir automatiquement
              </Button>
            )}
            <Button
              onClick={() => {
                setError("");
                setEditing(def.defaults ? ({ ...def.defaults } as unknown as ArtRow) : null);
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
            <Button variant="link" onClick={() => void main.refetch()}>
              Réessayer
            </Button>
          </div>
        ) : rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            Aucune ligne pour l'instant. Cliquez sur « {def.addLabel} ».
          </p>
        ) : (
          <DataTable
            rows={rows}
            cols={[...def.cols(ctx), actionCol]}
            {...(def.table === "art_orders" ? { onRowClick: (r: ArtRow) => setOrderView(r) } : {})}
          />
        )}
      </Panel>
      <Dialog open={labelView !== null} onOpenChange={(o) => !o && setLabelView(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Étiquette : {txt(labelView?.piece)}</DialogTitle>
            <DialogDescription>
              Texte à coller sur l'emballage, avec les pictogrammes indiqués. Relisez-le une fois
              avec la fiche de sécurité du fournisseur.
            </DialogDescription>
          </DialogHeader>
          {labelView &&
            settingsQ.data &&
            (() => {
              const text = labelText(
                labelView,
                byId(ctx, "art_sds", labelView.sds_id),
                settingsQ.data,
              );
              return (
                <>
                  {(() => {
                    const img = byId(ctx, "art_sds", labelView.sds_id)?.label_image_url;
                    return typeof img === "string" && img.startsWith("https://") ? (
                      <p className="text-sm">
                        Votre étiquette avec pictogrammes, dans Google Drive :{" "}
                        {extLink(img, "ouvrir l'image")}
                      </p>
                    ) : null;
                  })()}
                  <pre className="whitespace-pre-wrap rounded-md border bg-muted/40 p-4 text-xs leading-relaxed">
                    {text}
                  </pre>
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="outline"
                      onClick={() => {
                        void navigator.clipboard?.writeText(text);
                        setNotice("Texte de l'étiquette copié.");
                      }}
                    >
                      <ClipboardCopy /> Copier le texte
                    </Button>
                    <Button onClick={() => setLabelView(null)}>Fermer</Button>
                  </div>
                </>
              );
            })()}
        </DialogContent>
      </Dialog>
      <Dialog open={orderView !== null} onOpenChange={(o) => !o && setOrderView(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          {orderView && (
            <OrderRecap
              order={orderView}
              ctx={ctx}
              working={working}
              onPdf={() => void invoicePdf(orderView)}
              onMail={() =>
                void run(`mail-${orderView.id}`, async () => {
                  const x = await mailInvoice({
                    data: { companyId: company.id, orderId: orderView.id },
                  });
                  return `Facture ${x.invoice} envoyée à ${x.email}.`;
                })
              }
              onEdit={() => {
                setEditing(orderView);
                setOrderView(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={editing !== undefined} onOpenChange={(o) => !o && setEditing(undefined)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing?.id
                ? `Modifier ${txt(editing.ref ?? editing.name ?? editing.title ?? "")}`
                : def.addLabel}
            </DialogTitle>
            <DialogDescription>
              Les champs marqués * sont obligatoires. Numéros, dates et calculs se remplissent tout
              seuls.
            </DialogDescription>
          </DialogHeader>
          <form data-art-form onSubmit={submit} className="space-y-4">
            {(def.table === "art_customers" ||
              def.table === "art_orders" ||
              def.table === "art_quote_requests") && (
              <DictateButton
                hint={
                  def.table === "art_customers"
                    ? "Ex. : « Julie Martin, julie point martin arobase gmail point com, 06 12 34 56 78, Lyon »"
                    : def.table === "art_orders"
                      ? "Ex. : « 2 coffrets Rideau rouge pour Julie Martin »"
                      : "Ex. : « Mariage, 40 pièces, pour Sophie, sophie arobase gmail point com, bougies blanches et dorées »"
                }
                onText={(t) => fillByVoice(def.table, t)}
              />
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              {ART_FIELDS[def.table].map((f) => (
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
    </>
  );
}

/** Récapitulatif d'une commande : tout ce qui a été payé, la cliente, l'envoi et la facture. */
function OrderRecap({
  order: o,
  ctx,
  working,
  onPdf,
  onMail,
  onEdit,
}: {
  order: ArtRow;
  ctx: Ctx;
  working: string;
  onPdf: () => void;
  onMail: () => void;
  onEdit: () => void;
}) {
  const c = byId(ctx, "art_customers", o.customer_id);
  const p = byId(ctx, "art_products", o.product_id);
  const extra = Array.isArray(o.lines) ? (o.lines as Record<string, unknown>[]) : [];
  const rows = [
    { label: p ? productLabel(p) : "Article", qty: num(o.quantity) || 1, unit: num(o.unit_price) },
    ...extra.map((l) => ({
      label: txt(l["label"]),
      qty: num(l["quantity"]) || 1,
      unit: num(l["unit_price"]),
    })),
  ];
  const line = (k: string, v: ReactNode) => (
    <div className="flex justify-between gap-4 py-0.5">
      <span className="text-muted-foreground">{k}</span>
      <span className="text-right">{v}</span>
    </div>
  );
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          Commande {txt(o.ref)} · {money(o.total_ttc)}
        </DialogTitle>
        <DialogDescription>
          Passée le {aday(o.ordered_on)}
          {o.channel ? ` · ${txt(o.channel)}` : ""}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-5 text-sm">
        <section>
          <h3 className="mb-2 font-medium">Articles</h3>
          <table className="w-full">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="py-1 text-left font-normal">Désignation</th>
                <th className="py-1 text-right font-normal">Qté</th>
                <th className="py-1 text-right font-normal">Prix</th>
                <th className="py-1 text-right font-normal">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-b last:border-0">
                  <td className="py-1.5">{r.label}</td>
                  <td className="py-1.5 text-right">{r.qty}</td>
                  <td className="py-1.5 text-right">{eur(r.unit)}</td>
                  <td className="py-1.5 text-right">{eur(r.unit * r.qty)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="ml-auto mt-2 w-64">
            {num(o.discount) > 0 && line("Remise", `− ${eur(num(o.discount))}`)}
            {num(o.shipping_billed) > 0 && line("Envoi Mondial Relay", eur(num(o.shipping_billed)))}
            <div className="mt-1 flex justify-between border-t pt-1 font-semibold">
              <span>Total TTC</span>
              <span>{money(o.total_ttc)}</span>
            </div>
          </div>
        </section>
        <section className="grid gap-4 sm:grid-cols-2">
          <div>
            <h3 className="mb-1 font-medium">Cliente</h3>
            {c ? (
              <div className="space-y-0.5">
                <div>{customerLabel(c)}</div>
                {c.email ? <div className="text-muted-foreground">{txt(c.email)}</div> : null}
                {c.phone ? <div className="text-muted-foreground">{txt(c.phone)}</div> : null}
                {c.address ? <div>{txt(c.address)}</div> : null}
                {c.city ? <div>{txt(c.city)}</div> : null}
              </div>
            ) : (
              <p className="text-muted-foreground">—</p>
            )}
          </div>
          <div>
            <h3 className="mb-1 font-medium">Paiement et envoi</h3>
            {line("Paiement", badge(o.payment_status))}
            {o.paid_on ? line("Payé le", aday(o.paid_on)) : null}
            {o.payment_method ? line("Moyen", txt(o.payment_method)) : null}
            {line("Statut", badge(o.status))}
            {o.shipped_on ? line("Expédiée le", aday(o.shipped_on)) : null}
            {o.tracking ? line("Suivi", txt(o.tracking)) : null}
            {line(
              "Facture",
              o.invoice_number
                ? `${txt(o.invoice_number)}${o.invoice_sent_on ? ` · envoyée le ${aday(o.invoice_sent_on)}` : " · pas encore envoyée"}`
                : "après paiement",
            )}
          </div>
        </section>
        {o.notes ? (
          <section>
            <h3 className="mb-1 font-medium">Mot de la cliente</h3>
            <p className="whitespace-pre-wrap text-muted-foreground">{txt(o.notes)}</p>
          </section>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          {o.invoice_number ? (
            <>
              <Button variant="outline" onClick={onPdf} disabled={working !== ""}>
                <FileDown /> Facture PDF
              </Button>
              <Button variant="outline" onClick={onMail} disabled={working !== ""}>
                <Mail /> {o.invoice_sent_on ? "Renvoyer la facture" : "Envoyer la facture"}
              </Button>
            </>
          ) : null}
          <Button onClick={onEdit}>
            <Pencil /> Modifier
          </Button>
        </div>
      </div>
    </>
  );
}
