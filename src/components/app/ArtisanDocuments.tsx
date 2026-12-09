import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRouterState } from "@tanstack/react-router";
import {
  ArrowRightLeft,
  CheckCircle2,
  FileDown,
  Mail,
  Pencil,
  Plus,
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
import { DataTable, Kpi, KpiGrid, PageHeader, Panel, type Col } from "./ui";
import { aday, badge, txt, useArtRefs } from "./ArtisanModule";
import { DictateButton } from "./VoiceDictation";
import {
  artDocumentPdf,
  createCreditNote,
  deleteArt,
  listArt,
  quoteToInvoice,
  saveArtDocument,
  sendArtDocumentFn,
} from "@/lib/artisan.functions";
import { DOC_STATUSES, docTotal, parseVoiceLines, type ArtRow, type DocLine } from "@/lib/artisan";
import { eur } from "@/lib/fmt";
import type { Company } from "@/types/btp";

type Kind = "Devis" | "Facture" | "Avoir";
type Draft = {
  id?: string;
  kind: Kind;
  status: string;
  ref: string;
  customer_id: string;
  quote_request_id: string | null;
  issued_on: string;
  valid_until: string;
  lines: DocLine[];
  discount: number;
  shipping: number;
  deposit_pct: number;
  paid_on: string;
  payment_method: string;
  notes: string;
  terms: string;
  reason: string;
};
const today = () => new Date().toISOString().slice(0, 10);
const n = (v: unknown) => Number(v ?? 0) || 0;
const blank = (kind: Kind): Draft => ({
  kind,
  status: "Brouillon",
  ref: "",
  customer_id: "",
  quote_request_id: null,
  issued_on: today(),
  valid_until: "",
  lines: [{ label: "", qty: 1, unit_price: 0 }],
  discount: 0,
  shipping: 0,
  deposit_pct: kind === "Devis" ? 30 : 0,
  paid_on: "",
  payment_method: "",
  notes: "",
  terms: "",
  reason: "",
});
const fromRow = (r: ArtRow): Draft => ({
  id: r.id,
  kind: r.kind === "Facture" ? "Facture" : r.kind === "Avoir" ? "Avoir" : "Devis",
  status: String(r.status ?? "Brouillon"),
  ref: String(r.ref ?? ""),
  customer_id: String(r.customer_id ?? ""),
  quote_request_id: (r.quote_request_id as string | null) ?? null,
  issued_on: String(r.issued_on ?? today()),
  valid_until: String(r.valid_until ?? ""),
  lines:
    Array.isArray(r.lines) && r.lines.length
      ? (r.lines as DocLine[]).map((l) => ({
          label: String(l.label ?? ""),
          qty: n(l.qty),
          unit_price: n(l.unit_price),
        }))
      : [{ label: "", qty: 1, unit_price: 0 }],
  discount: n(r.discount),
  shipping: n(r.shipping),
  deposit_pct: n(r.deposit_pct),
  paid_on: String(r.paid_on ?? ""),
  payment_method: String(r.payment_method ?? ""),
  notes: String(r.notes ?? ""),
  terms: String(r.terms ?? ""),
  reason: String(r.reason ?? ""),
});
const PAYMENTS = [
  "Virement",
  "Carte bancaire",
  "Carte bancaire (Stripe)",
  "Espèces",
  "Chèque",
  "PayPal",
  "Lydia / Wero",
];

/** Devis et factures pour les particuliers : sur mesure, événements, ventes hors boutique. */
export function ArtisanDocuments({ company }: { company: Company }) {
  const list = useServerFn(listArt),
    save = useServerFn(saveArtDocument),
    toInvoice = useServerFn(quoteToInvoice),
    send = useServerFn(sendArtDocumentFn),
    pdf = useServerFn(artDocumentPdf),
    remove = useServerFn(deleteArt),
    credit = useServerFn(createCreditNote);
  const qc = useQueryClient();
  const docs = useQuery({
    queryKey: ["art", company.id, "art_documents"],
    queryFn: () => list({ data: { table: "art_documents", companyId: company.id } }),
  });
  const refs = useArtRefs(company.id, ["art_customers", "art_products"]);
  const customers = refs.data?.art_customers ?? [];
  const products = refs.data?.art_products ?? [];
  const [filter, setFilter] = useState<"Tous" | Kind>("Tous");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const docParam = useRouterState({
    select: (r) => (r.location.search as Record<string, unknown>)["doc"],
  });

  useEffect(() => {
    if (typeof docParam !== "string" || !docs.data) return;
    const r = docs.data.find((d) => d.id === docParam);
    if (r) setDraft(fromRow(r));
  }, [docParam, docs.data]);

  const all = docs.data ?? [];
  const rows = filter === "Tous" ? all : all.filter((r) => r.kind === filter);
  const custName = (id: unknown) => {
    const c = customers.find((x) => x.id === id);
    return c ? [c.first_name, c.last_name].filter(Boolean).join(" ") || String(c.email ?? "") : "—";
  };
  const year = today().slice(0, 4);
  const kpis = useMemo(() => {
    const waiting = all.filter((r) => r.kind === "Devis" && r.status === "Envoyé");
    const toCash = all.filter((r) => r.kind === "Facture" && r.status === "Émise");
    const cashed = all.filter(
      (r) =>
        r.kind === "Facture" && r.status === "Payée" && String(r.paid_on ?? "").startsWith(year),
    );
    const sum = (x: ArtRow[]) => x.reduce((a, r) => a + n(r.total_ttc), 0);
    return {
      waiting: waiting.length,
      waitingAmt: sum(waiting),
      toCash: sum(toCash),
      cashed: sum(cashed),
    };
  }, [all, year]);

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["art", company.id] }),
      qc.invalidateQueries({ queryKey: ["art-refs", company.id] }),
    ]);
  async function run(key: string, fn: () => Promise<string>) {
    setBusy(key);
    setError("");
    try {
      setNotice(await fn());
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action impossible");
    } finally {
      setBusy("");
    }
  }
  const locked = Boolean(draft && draft.kind !== "Devis" && draft.ref);
  const total = draft ? docTotal(draft.lines, draft.discount, draft.shipping) : 0;
  const patch = (p: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...p } : d));
  const setLine = (i: number, p: Partial<DocLine>) =>
    setDraft((d) =>
      d ? { ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) } : d,
    );

  async function submit(statusOverride?: string) {
    if (!draft) return;
    await run("save", async () => {
      const lines = draft.lines.filter((l) => l.label.trim());
      const status = statusOverride ?? draft.status;
      const out = await save({
        data: {
          companyId: company.id,
          ...(draft.id ? { id: draft.id } : {}),
          kind: draft.kind,
          status: status as never,
          customer_id: draft.customer_id || null,
          quote_request_id: draft.quote_request_id,
          issued_on: draft.issued_on,
          valid_until: draft.kind === "Devis" && draft.valid_until ? draft.valid_until : null,
          lines,
          discount: draft.discount,
          shipping: draft.shipping,
          deposit_pct: draft.deposit_pct,
          paid_on: status === "Payée" ? draft.paid_on || today() : null,
          payment_method: draft.payment_method,
          notes: draft.notes,
          terms: draft.terms,
          reason: draft.reason,
        },
      });
      setDraft(null);
      return out.kind === "Facture" && out.ref
        ? `Facture ${txt(out.ref)} enregistrée (${eur(n(out.total_ttc))}).`
        : `${txt(out.kind)} ${txt(out.ref) === "—" ? "" : txt(out.ref)} enregistré (${eur(n(out.total_ttc))}).`;
    });
  }
  async function download(r: ArtRow) {
    await run(`pdf-${r.id}`, async () => {
      const x = await pdf({ data: { companyId: company.id, documentId: r.id } });
      const bin = Uint8Array.from(atob(x.base64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bin], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = x.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return `${x.name} téléchargé.`;
    });
  }

  const cols: Col<ArtRow>[] = [
    { key: "kind", label: "Type", render: (r) => txt(r.kind) },
    {
      key: "ref",
      label: "N°",
      render: (r) =>
        r.ref ? String(r.ref) : <span className="text-muted-foreground">brouillon</span>,
    },
    { key: "issued_on", label: "Date", render: (r) => aday(r.issued_on) },
    { key: "customer", label: "Cliente", render: (r) => custName(r.customer_id) },
    {
      key: "total",
      label: "Total",
      align: "right",
      render: (r) => eur(r.kind === "Avoir" ? -n(r.total_ttc) : n(r.total_ttc)),
    },
    {
      key: "status",
      label: "Statut",
      render: (r) => badge(r.kind === "Avoir" && r.status === "Payée" ? "Remboursé" : r.status),
    },
    {
      key: "_a",
      label: "",
      render: (r) => (
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            title="PDF"
            aria-label="Télécharger le PDF"
            disabled={busy !== "" || (r.kind !== "Devis" && !r.ref)}
            onClick={() => void download(r)}
          >
            <FileDown />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            title={r.sent_on ? "Renvoyer par e-mail" : "Envoyer par e-mail"}
            aria-label="Envoyer par e-mail"
            disabled={busy !== "" || (r.kind !== "Devis" && !r.ref)}
            onClick={() =>
              void run(`mail-${r.id}`, async () => {
                const x = await send({ data: { companyId: company.id, documentId: r.id } });
                return `${txt(r.kind)} ${x.ref} envoyé à ${x.email}.`;
              })
            }
          >
            <Mail className={busy === `mail-${r.id}` ? "animate-pulse" : ""} />
          </Button>
          {r.kind === "Devis" && !["Refusé", "Annulée"].includes(String(r.status)) && (
            <Button
              size="sm"
              variant="ghost"
              title="Accepté : faire la facture"
              aria-label="Transformer en facture"
              disabled={busy !== ""}
              onClick={() =>
                void run(`inv-${r.id}`, async () => {
                  const f = await toInvoice({ data: { companyId: company.id, documentId: r.id } });
                  setDraft(fromRow(f));
                  return "Facture préparée à partir du devis : vérifiez puis cliquez « Émettre la facture ».";
                })
              }
            >
              <ArrowRightLeft />
            </Button>
          )}
          {r.kind === "Facture" && r.ref && r.status !== "Annulée" && (
            <Button
              size="sm"
              variant="ghost"
              title="Faire un avoir (annuler ou rembourser)"
              aria-label="Faire un avoir"
              disabled={busy !== ""}
              onClick={() =>
                void run(`av-${r.id}`, async () => {
                  const a = await credit({ data: { companyId: company.id, documentId: r.id } });
                  setDraft(fromRow(a));
                  return "Avoir préparé : ajustez le montant si le remboursement est partiel, indiquez le motif, puis « Émettre l'avoir ».";
                })
              }
            >
              <Undo2 />
            </Button>
          )}
          {r.kind === "Facture" && r.status === "Émise" && (
            <Button
              size="sm"
              variant="ghost"
              title="Marquer payée"
              aria-label="Marquer payée"
              disabled={busy !== ""}
              onClick={() => setDraft({ ...fromRow(r), status: "Payée", paid_on: today() })}
            >
              <CheckCircle2 />
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            aria-label="Ouvrir"
            onClick={() => setDraft(fromRow(r))}
          >
            <Pencil />
          </Button>
          {!(r.kind !== "Devis" && r.ref) && (
            <Button
              size="sm"
              variant="ghost"
              aria-label="Supprimer"
              disabled={busy !== ""}
              onClick={() => {
                if (!window.confirm("Supprimer ce brouillon ?")) return;
                void run(`del-${r.id}`, async () => {
                  await remove({
                    data: { companyId: company.id, table: "art_documents", id: r.id },
                  });
                  return "Supprimé.";
                });
              }}
            >
              <Trash2 />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        pole="Ventes"
        title="Devis & factures"
        description="Pour les particuliers et les créations sur mesure. Les commandes de la boutique ont déjà leur facture automatique (onglet Commandes). Numérotation continue, mentions micro-entreprise et TVA ajoutées toutes seules."
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setDraft(blank("Facture"))}>
              <Plus /> Facture
            </Button>
            <Button onClick={() => setDraft(blank("Devis"))}>
              <Plus /> Devis
            </Button>
          </div>
        }
      />
      <KpiGrid>
        <Kpi
          label="Devis en attente de réponse"
          value={docs.isPending ? "…" : `${kpis.waiting} · ${eur(kpis.waitingAmt)}`}
        />
        <Kpi
          label="Factures à encaisser"
          value={docs.isPending ? "…" : eur(kpis.toCash)}
          tone={kpis.toCash > 0 ? "warning" : "default"}
        />
        <Kpi
          label={`Encaissé par facture en ${year}`}
          value={docs.isPending ? "…" : eur(kpis.cashed)}
          tone="success"
        />
      </KpiGrid>
      {notice && (
        <p role="status" className="mb-4 break-words rounded-md bg-success-soft p-3 text-sm">
          {notice}
        </p>
      )}
      {error && !draft && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {error}
        </p>
      )}
      <Panel
        title={`${rows.length} document${rows.length > 1 ? "s" : ""}`}
        actions={
          <div className="flex gap-1" role="group" aria-label="Filtrer">
            {(["Tous", "Devis", "Facture"] as const).map((f) => (
              <Button
                key={f}
                size="sm"
                variant={filter === f ? "default" : "outline"}
                onClick={() => setFilter(f)}
              >
                {f === "Facture" ? "Factures" : f}
              </Button>
            ))}
          </div>
        }
      >
        {docs.isPending ? (
          <p role="status" className="p-4 text-sm">
            Chargement…
          </p>
        ) : docs.error ? (
          <div role="alert" className="p-4 text-sm">
            Données indisponibles.{" "}
            <Button variant="link" onClick={() => void docs.refetch()}>
              Réessayer
            </Button>
          </div>
        ) : rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            Aucun document. Créez un devis ici, ou depuis « Demandes de devis » (bouton{" "}
            <strong>Créer le devis</strong> sur la ligne).
          </p>
        ) : (
          <DataTable rows={rows} cols={cols} />
        )}
      </Panel>

      <Dialog open={draft !== null} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          {draft && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {draft.kind} {draft.ref || "(nouveau)"}
                </DialogTitle>
                <DialogDescription>
                  {draft.kind === "Avoir"
                    ? locked
                      ? "Avoir émis : contenu figé. Marquez-le « Remboursé » quand l'argent est rendu : il vient alors en moins dans le livre des recettes et l'URSSAF."
                      : "L'avoir annule tout ou partie d'une facture émise (la facture, elle, ne change jamais). Le numéro AV est donné à l'émission."
                    : locked
                      ? "Facture émise : son contenu est figé (obligation légale). Vous pouvez encore la marquer payée ou l'annuler."
                      : draft.kind === "Devis"
                        ? "Le numéro DEV est donné à l'enregistrement, valable 30 jours par défaut."
                        : "Le numéro de facture (suite continue avec vos commandes) est donné quand vous cliquez « Émettre la facture »."}
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="doc-customer">Cliente</Label>
                  <select
                    id="doc-customer"
                    className="native-select w-full"
                    disabled={locked}
                    value={draft.customer_id}
                    onChange={(e) => patch({ customer_id: e.target.value })}
                  >
                    <option value="">— choisir —</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {[c.first_name, c.last_name].filter(Boolean).join(" ") ||
                          String(c.email ?? "")}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-muted-foreground">
                    Nouvelle cliente ? Ajoutez-la d'abord dans « Clientes » (la dictée y marche
                    aussi).
                  </p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="doc-date">Date</Label>
                  <Input
                    id="doc-date"
                    type="date"
                    disabled={locked}
                    value={draft.issued_on}
                    onChange={(e) => patch({ issued_on: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <Label>Lignes</Label>
                  {!locked && (
                    <div className="flex flex-wrap items-start gap-2">
                      <DictateButton
                        label="Dicter des lignes"
                        hint="Ex. : « 40 bougies mariage à 6,50 euros, 1 livraison à 15 euros »"
                        onText={(t) => {
                          const add = parseVoiceLines(t);
                          if (add.length)
                            setDraft((d) =>
                              d
                                ? {
                                    ...d,
                                    lines: [...d.lines.filter((l) => l.label.trim()), ...add],
                                  }
                                : d,
                            );
                        }}
                      />
                      <select
                        aria-label="Ajouter un produit du catalogue"
                        className="native-select h-9"
                        value=""
                        onChange={(e) => {
                          const p = products.find((x) => x.id === e.target.value);
                          if (p)
                            setDraft((d) =>
                              d
                                ? {
                                    ...d,
                                    lines: [
                                      ...d.lines.filter((l) => l.label.trim()),
                                      { label: String(p.name), qty: 1, unit_price: n(p.price_ttc) },
                                    ],
                                  }
                                : d,
                            );
                        }}
                      >
                        <option value="">+ produit du catalogue</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {String(p.name)} · {eur(n(p.price_ttc))}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
                {draft.lines.map((l, i) => (
                  <div
                    key={i}
                    className="grid grid-cols-[1fr_70px_100px_90px_32px] items-center gap-2"
                  >
                    <Input
                      aria-label={`Libellé ligne ${i + 1}`}
                      placeholder="Ex. : Bougie moulée personnalisée"
                      disabled={locked}
                      value={l.label}
                      onChange={(e) => setLine(i, { label: e.target.value })}
                    />
                    <Input
                      aria-label={`Quantité ligne ${i + 1}`}
                      type="number"
                      min="0"
                      step="1"
                      disabled={locked}
                      value={l.qty}
                      onChange={(e) => setLine(i, { qty: Number(e.target.value) })}
                    />
                    <Input
                      aria-label={`Prix unitaire ligne ${i + 1}`}
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={locked}
                      value={l.unit_price}
                      onChange={(e) => setLine(i, { unit_price: Number(e.target.value) })}
                    />
                    <span className="text-right text-sm tabular-nums">
                      {eur(Math.round(l.qty * l.unit_price * 100) / 100)}
                    </span>
                    {!locked && (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Retirer la ligne ${i + 1}`}
                        onClick={() =>
                          setDraft((d) =>
                            d
                              ? {
                                  ...d,
                                  lines:
                                    d.lines.length > 1
                                      ? d.lines.filter((_, j) => j !== i)
                                      : [{ label: "", qty: 1, unit_price: 0 }],
                                }
                              : d,
                          )
                        }
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                ))}
                {!locked && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      patch({ lines: [...draft.lines, { label: "", qty: 1, unit_price: 0 }] })
                    }
                  >
                    <Plus /> Ligne
                  </Button>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="doc-discount">Remise (€)</Label>
                  <Input
                    id="doc-discount"
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={locked}
                    value={draft.discount}
                    onChange={(e) => patch({ discount: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="doc-ship">Livraison (€)</Label>
                  <Input
                    id="doc-ship"
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={locked}
                    value={draft.shipping}
                    onChange={(e) => patch({ shipping: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="doc-dep">Acompte (%)</Label>
                  <Input
                    id="doc-dep"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    disabled={locked}
                    value={draft.deposit_pct}
                    onChange={(e) => patch({ deposit_pct: Number(e.target.value) })}
                  />
                </div>
                <div className="flex flex-col justify-end">
                  <p className="text-right text-lg font-semibold tabular-nums">{eur(total)}</p>
                  {draft.deposit_pct > 0 && (
                    <p className="text-right text-xs text-muted-foreground">
                      acompte {eur(Math.round(total * draft.deposit_pct) / 100)}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor="doc-status">Statut</Label>
                  <select
                    id="doc-status"
                    className="native-select w-full"
                    value={draft.status}
                    onChange={(e) => patch({ status: e.target.value })}
                  >
                    {DOC_STATUSES[draft.kind]
                      .filter((s) => !(locked && s === "Brouillon"))
                      .map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                  </select>
                </div>
                {draft.kind === "Devis" ? (
                  <div className="space-y-1">
                    <Label htmlFor="doc-valid">Valable jusqu'au</Label>
                    <Input
                      id="doc-valid"
                      type="date"
                      value={draft.valid_until}
                      onChange={(e) => patch({ valid_until: e.target.value })}
                    />
                  </div>
                ) : (
                  draft.status === "Payée" && (
                    <>
                      <div className="space-y-1">
                        <Label htmlFor="doc-paid">
                          {draft.kind === "Avoir" ? "Remboursé le" : "Payée le"}
                        </Label>
                        <Input
                          id="doc-paid"
                          type="date"
                          value={draft.paid_on}
                          onChange={(e) => patch({ paid_on: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="doc-pm">Moyen de paiement</Label>
                        <select
                          id="doc-pm"
                          className="native-select w-full"
                          value={draft.payment_method}
                          onChange={(e) => patch({ payment_method: e.target.value })}
                        >
                          <option value="">—</option>
                          {PAYMENTS.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )
                )}
              </div>
              {draft.kind === "Avoir" && (
                <div className="space-y-1">
                  <Label htmlFor="doc-reason">Motif de l'avoir</Label>
                  <Input
                    id="doc-reason"
                    disabled={locked}
                    placeholder="Ex. : bougie arrivée cassée, commande annulée"
                    value={draft.reason}
                    onChange={(e) => patch({ reason: e.target.value })}
                  />
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="doc-notes">Note pour la cliente</Label>
                  <Textarea
                    id="doc-notes"
                    rows={2}
                    value={draft.notes}
                    onChange={(e) => patch({ notes: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="doc-terms">Conditions (délai, acompte, retrait…)</Label>
                  <Textarea
                    id="doc-terms"
                    rows={2}
                    value={draft.terms}
                    onChange={(e) => patch({ terms: e.target.value })}
                  />
                </div>
              </div>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => setDraft(null)}>
                  Fermer
                </Button>
                <Button
                  variant={draft.kind === "Facture" && !draft.ref ? "outline" : "default"}
                  disabled={busy !== ""}
                  onClick={() => void submit()}
                >
                  Enregistrer
                </Button>
                {draft.kind === "Facture" && !draft.ref && (
                  <Button
                    disabled={busy !== ""}
                    onClick={() => void submit(draft.status === "Payée" ? "Payée" : "Émise")}
                  >
                    Émettre la facture
                  </Button>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
