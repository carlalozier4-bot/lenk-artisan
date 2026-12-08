import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { openPdf } from "@/lib/open-pdf";
import { blobToBase64, useVoiceRecorder } from "./useVoiceRecorder";
import { visitSlipPdf } from "@/lib/immo-letters-pdf";
import { MonthCalendar } from "./MonthCalendar";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Download, Eraser, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, Kpi, KpiGrid, Panel, Status, type Col } from "./ui";
import { FieldInput } from "./ImmoModule";
import {
  deleteMyTrip,
  getMyImmo,
  getVisitSlipSignature,
  saveMyClient,
  saveMyImmo,
  saveMyTrip,
  saveVisitFeedback,
  dictateVisitFeedback,
  signVisitSlip,
} from "@/lib/immo-collab.functions";
import {
  ACTIVE_MANDATE_STATUSES,
  FIELDS,
  PIPELINE_STAGES,
  cell,
  type ImmoTable,
  type Row,
} from "@/lib/immo";
import { commissionLines, commissionStatementPdf } from "@/lib/immo-commission-pdf";
import { eur } from "@/lib/fmt";

const num = (v: unknown) => Number(v ?? 0) || 0;
const txt = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
const day = (v: unknown) =>
  v
    ? new Date(String(v).length <= 10 ? `${v}T00:00:00` : String(v)).toLocaleDateString("fr-FR")
    : "—";
const dayTime = (v: unknown) =>
  v ? new Date(String(v)).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—";
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Action impossible");

type CollabTable =
  "immo_mandates" | "immo_opportunities" | "immo_appointments" | "immo_diagnostics";
const TITLES: Record<CollabTable, string> = {
  immo_mandates: "mandat",
  immo_opportunities: "acquéreur",
  immo_appointments: "rendez-vous",
  immo_diagnostics: "dossier de diagnostics",
};

/** Espace du négociateur : uniquement ses propres dossiers (contrôlé par le serveur). */
export function ImmoCollabSpace() {
  const load = useServerFn(getMyImmo);
  const q = useQuery({ queryKey: ["my-immo"], queryFn: () => load(), retry: false });
  const [edit, setEdit] = useState<{ table: CollabTable; row: Row | null } | null>(null);
  if (q.isPending) return <p role="status">Chargement de votre activité…</p>;
  if (q.error)
    return (
      <p role="alert" className="rounded-md border p-4 text-sm">
        {errMsg(q.error)}
      </p>
    );
  const d = q.data;
  return (
    <div className="space-y-5">
      <Tabs defaultValue="perf" className="space-y-4">
        <TabsList className="flex h-auto w-full flex-wrap justify-start">
          <TabsTrigger value="perf">Mes performances</TabsTrigger>
          <TabsTrigger value="ventes">Ventes & locations</TabsTrigger>
          <TabsTrigger value="mandats">Mes mandats</TabsTrigger>
          <TabsTrigger value="pipeline">Mes acquéreurs</TabsTrigger>
          <TabsTrigger value="clients">Mes clients</TabsTrigger>
          <TabsTrigger value="agenda">Agenda</TabsTrigger>
          <TabsTrigger value="visite">Bon de visite</TabsTrigger>
          <TabsTrigger value="ddt">Diagnostics</TabsTrigger>
          <TabsTrigger value="moi">Carte T & km</TabsTrigger>
        </TabsList>
        <TabsContent value="perf">
          <Performance d={d} />
        </TabsContent>
        <TabsContent value="ventes">
          <Sales d={d} />
        </TabsContent>
        <TabsContent value="mandats">
          <ListPanel
            title="Mes mandats"
            add="Nouveau mandat"
            onAdd={() => setEdit({ table: "immo_mandates", row: null })}
            note="Chaque mandat saisi est inscrit immédiatement au registre loi Hoguet de l'agence."
            rows={d.mandates}
            onEdit={(row) => setEdit({ table: "immo_mandates", row })}
            cols={[
              {
                key: "r",
                label: "Mandat",
                render: (r) => <span className="font-medium">{txt(r.ref)}</span>,
              },
              { key: "t", label: "Type", render: (r) => txt(r.mandate_type) },
              {
                key: "b",
                label: "Bien",
                render: (r) => [r.property_type, r.city].filter(Boolean).join(" · ") || "—",
              },
              { key: "v", label: "Vendeur", render: (r) => txt(r.seller_name) },
              { key: "f", label: "Prix FAI", align: "right", render: (r) => eur(num(r.price_fai)) },
              {
                key: "h",
                label: "Honoraires TTC",
                align: "right",
                render: (r) => eur(num(r.fee_ttc)),
              },
              {
                key: "s",
                label: "Statut",
                render: (r) => (
                  <Status
                    tone={ACTIVE_MANDATE_STATUSES.includes(String(r.status)) ? "info" : "neutral"}
                  >
                    {txt(r.status)}
                  </Status>
                ),
              },
              { key: "e", label: "Échéance", render: (r) => day(r.expires_on) },
            ]}
          />
        </TabsContent>
        <TabsContent value="pipeline">
          <ListPanel
            title="Mes acquéreurs"
            add="Nouvel acquéreur"
            onAdd={() => setEdit({ table: "immo_opportunities", row: null })}
            rows={d.opportunities}
            onEdit={(row) => setEdit({ table: "immo_opportunities", row })}
            cols={[
              {
                key: "p",
                label: "Acquéreur",
                render: (r) => <span className="font-medium">{txt(r.prospect_name)}</span>,
              },
              {
                key: "m",
                label: "Bien",
                render: (r) => txt(d.mandates.find((m) => m.id === r.mandate_id)?.ref),
              },
              {
                key: "e",
                label: "Étape",
                render: (r) => (
                  <Status tone="info">{PIPELINE_STAGES[num(r.stage) - 1] ?? "—"}</Status>
                ),
              },
              {
                key: "w",
                label: "CA pondéré",
                align: "right",
                render: (r) => eur(num(r.weighted_fee)),
              },
              { key: "c", label: "Dernier contact", render: (r) => day(r.last_contact) },
              { key: "n", label: "Prochaine action", render: (r) => txt(r.next_action) },
              { key: "s", label: "Statut", render: (r) => txt(r.status) },
            ]}
          />
        </TabsContent>
        <TabsContent value="clients">
          <Clients d={d} />
        </TabsContent>
        <TabsContent value="agenda">
          <MonthCalendar rows={d.appointments} />
          <ListPanel
            title="Mon agenda"
            add="Nouveau rendez-vous"
            onAdd={() => setEdit({ table: "immo_appointments", row: null })}
            rows={d.appointments}
            onEdit={(row) => setEdit({ table: "immo_appointments", row })}
            cols={[
              {
                key: "d",
                label: "Quand",
                render: (r) => <span className="font-medium">{dayTime(r.starts_at)}</span>,
              },
              { key: "k", label: "Rendez-vous", render: (r) => txt(r.kind) },
              { key: "p", label: "Parties", render: (r) => txt(r.parties) },
              { key: "l", label: "Lieu", render: (r) => txt(r.place) },
              {
                key: "s",
                label: "Statut",
                render: (r) => (
                  <Status tone={r.status === "Réalisé" ? "success" : "info"}>
                    {txt(r.status)}
                  </Status>
                ),
              },
            ]}
          />
        </TabsContent>
        <TabsContent value="visite">
          <VisitSlips d={d} />
        </TabsContent>
        <TabsContent value="ddt">
          <ListPanel
            title="Diagnostics de mes biens"
            add="Nouveau dossier DDT"
            onAdd={() => setEdit({ table: "immo_diagnostics", row: null })}
            rows={d.diagnostics}
            onEdit={(row) => setEdit({ table: "immo_diagnostics", row })}
            cols={[
              { key: "r", label: "Dossier", render: (r) => txt(r.ref) },
              {
                key: "m",
                label: "Mandat",
                render: (r) => txt(d.mandates.find((m) => m.id === r.mandate_id)?.ref),
              },
              { key: "d", label: "Date", render: (r) => day(r.done_on) },
              {
                key: "p",
                label: "DPE",
                render: (r) => (
                  <Status tone={r.dpe_class === "F" || r.dpe_class === "G" ? "warning" : "neutral"}>
                    {txt(r.dpe_class)}
                  </Status>
                ),
              },
              { key: "a", label: "Audit énergétique", render: (r) => txt(r.energy_audit) },
              {
                key: "s",
                label: "Statut",
                render: (r) => (
                  <Status tone={r.status === "DDT Complet & Conforme" ? "success" : "warning"}>
                    {txt(r.status)}
                  </Status>
                ),
              },
            ]}
          />
        </TabsContent>
        <TabsContent value="moi">
          <Me d={d} />
        </TabsContent>
      </Tabs>
      {edit && (
        <EditDialog
          table={edit.table}
          row={edit.row}
          mandates={d.mandates}
          onClose={() => setEdit(null)}
        />
      )}
    </div>
  );
}

type Data = Awaited<ReturnType<typeof getMyImmo>>;

function ListPanel({
  title,
  add,
  onAdd,
  rows,
  cols,
  onEdit,
  note,
}: {
  title: string;
  add: string;
  onAdd: () => void;
  rows: Row[];
  cols: Col<Row>[];
  onEdit: (r: Row) => void;
  note?: string;
}) {
  return (
    <Panel
      title={`${title} (${rows.length})`}
      actions={
        <Button size="sm" onClick={onAdd}>
          <Plus />
          {add}
        </Button>
      }
    >
      {note && <p className="px-4 pt-3 text-xs text-muted-foreground">{note}</p>}
      {rows.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">Rien pour l'instant.</p>
      ) : (
        <DataTable
          rows={rows}
          cols={[
            ...cols,
            {
              key: "_e",
              label: "",
              render: (r) => (
                <Button size="sm" variant="ghost" aria-label="Modifier" onClick={() => onEdit(r)}>
                  <Pencil />
                </Button>
              ),
            },
          ]}
        />
      )}
    </Panel>
  );
}

function EditDialog({
  table,
  row,
  mandates,
  onClose,
}: {
  table: CollabTable;
  row: Row | null;
  mandates: Row[];
  onClose: () => void;
}) {
  const save = useServerFn(saveMyImmo),
    qc = useQueryClient();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const fields = FIELDS[table as ImmoTable].filter((f) => f.key !== "negotiator_id");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      values: Record<string, unknown> = {};
    for (const f of fields)
      values[f.key] = f.kind === "bool" ? form.get(f.key) === "on" : (form.get(f.key) ?? "");
    setBusy(true);
    setError("");
    try {
      await save({ data: { table, ...(row ? { id: row.id } : {}), values } });
      await qc.invalidateQueries({ queryKey: ["my-immo"] });
      onClose();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {row ? `Modifier le ${TITLES[table]}` : `Nouveau ${TITLES[table]}`}
          </DialogTitle>
          <DialogDescription>Les champs marqués * sont obligatoires.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((f) => (
              <FieldInput
                key={f.key}
                f={f}
                row={row}
                refs={{ immo_mandates: mandates }}
                locked={false}
              />
            ))}
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Annuler
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Enregistrement…" : "Enregistrer"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Alerts({ alerts }: { alerts: Data["alerts"] }) {
  if (alerts.length === 0)
    return (
      <p className="rounded-md border p-4 text-sm text-muted-foreground">
        Aucune alerte : tout est à jour.
      </p>
    );
  return (
    <ul className="space-y-2">
      {alerts.map((a) => (
        <li
          key={a.id}
          className={`flex gap-3 rounded-md border p-3 text-sm ${a.level === "danger" ? "border-destructive/40" : "border-amber/50"}`}
        >
          <AlertTriangle
            className={`mt-0.5 h-4 w-4 shrink-0 ${a.level === "danger" ? "text-destructive" : "text-amber-600"}`}
          />
          <span>
            <strong>{a.title}</strong>
            <br />
            <span className="text-muted-foreground">{a.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Performance({ d }: { d: Data }) {
  const year = String(new Date().getFullYear());
  const tx = d.transactions.filter(
    (t) => t.status !== "Annulée" && String(t.act_date ?? "").startsWith(year),
  );
  const ht = tx.reduce((s, t) => s + num(t.fee_ht), 0),
    com = tx.reduce((s, t) => s + num(t.commission_ht), 0);
  const target = num(d.negotiator.annual_target);
  const excl = d.mandates.filter((m) => String(m.mandate_type).includes("Exclusif")).length;
  const won = d.opportunities.filter((o) => o.status === "Gagné / Conclu").length;
  const pipe = d.opportunities
    .filter((o) => o.status === "En cours")
    .reduce((s, o) => s + num(o.weighted_fee), 0);
  return (
    <div className="space-y-5">
      <KpiGrid>
        <Kpi
          label={`CA honoraires HT ${year}`}
          value={eur(ht)}
          tone="success"
          {...(target
            ? { hint: `Objectif ${eur(target)} · ${Math.round((ht / target) * 100)} %` }
            : {})}
        />
        <Kpi
          label="Mes commissions HT"
          value={eur(com)}
          hint={`Rétrocession ${Math.round(num(d.negotiator.retrocession_rate) * 100)} %`}
        />
        <Kpi
          label="Mandats rentrés"
          value={String(d.mandates.length)}
          hint={`dont ${excl} exclusif(s)`}
          tone="info"
        />
        <Kpi
          label="CA pondéré en cours"
          value={eur(pipe)}
          hint={
            d.opportunities.length
              ? `Transformation ${Math.round((won / d.opportunities.length) * 100)} %`
              : "Aucun acquéreur"
          }
        />
      </KpiGrid>
      {target > 0 && (
        <div aria-label="Progression vers l'objectif">
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary"
              style={{ width: `${Math.min(100, Math.round((ht / target) * 100))}%` }}
            />
          </div>
        </div>
      )}
      <Panel title={`Mes alertes (${d.alerts.length})`}>
        <div className="p-4">
          <Alerts alerts={d.alerts} />
        </div>
      </Panel>
    </div>
  );
}

function Sales({ d }: { d: Data }) {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lines = useMemo(() => commissionLines(d.transactions, month), [d.transactions, month]);
  async function pdf() {
    setBusy(true);
    setError("");
    try {
      const bytes = await commissionStatementPdf({
        agency: String(d.company["name"] ?? ""),
        agencyInfo: [
          d.company["address"],
          d.company["siret"] ? `SIRET ${d.company["siret"]}` : "",
          d.company["qualibat_number"] ? `Carte ${d.company["qualibat_number"]}` : "",
        ]
          .filter(Boolean)
          .join(" · "),
        negotiator: String(d.negotiator.name ?? ""),
        month,
        transactions: d.transactions,
      });
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `releve-commissions-${month}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      <Panel
        title="Relevé de commissions mensuel"
        actions={
          <div className="flex items-end gap-2">
            <div>
              <Label htmlFor="rel-mois" className="text-xs">
                Mois
              </Label>
              <Input
                id="rel-mois"
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="h-9"
              />
            </div>
            <Button size="sm" onClick={pdf} disabled={busy}>
              <Download />
              {busy ? "Préparation…" : "Télécharger le PDF"}
            </Button>
          </div>
        }
      >
        <p className="p-4 text-sm">
          {lines.length} transaction(s) en {month} · commissions{" "}
          <strong>{eur(lines.reduce((s, t) => s + num(t.commission_ht), 0))}</strong> HT
        </p>
        {error && (
          <p role="alert" className="px-4 pb-4 text-sm text-destructive">
            {error}
          </p>
        )}
      </Panel>
      <Panel title={`Mes contrats signés (${d.transactions.length})`}>
        {d.transactions.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            Aucune vente ou location enregistrée à votre nom.
          </p>
        ) : (
          <DataTable
            rows={d.transactions}
            cols={[
              { key: "d", label: "Date acte", render: (r) => day(r.act_date) },
              { key: "o", label: "Opération", render: (r) => txt(r.operation) },
              { key: "b", label: "Bien", render: (r) => txt(r.property_label) },
              { key: "a", label: "Acquéreur / preneur", render: (r) => txt(r.buyer_name) },
              { key: "m", label: "Montant", align: "right", render: (r) => eur(num(r.amount)) },
              {
                key: "h",
                label: "Honoraires HT",
                align: "right",
                render: (r) => eur(num(r.fee_ht)),
              },
              {
                key: "c",
                label: "Ma commission HT",
                align: "right",
                render: (r) => <strong>{eur(num(r.commission_ht))}</strong>,
              },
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
            ]}
          />
        )}
        <p className="p-4 text-xs text-muted-foreground">
          Les transactions sont enregistrées par l'agence. Une commission n'est due qu'après
          l'encaissement des honoraires.
        </p>
      </Panel>
    </div>
  );
}

function Clients({ d }: { d: Data }) {
  const save = useServerFn(saveMyClient),
    qc = useQueryClient();
  const [edit, setEdit] = useState<Row | null | undefined>(undefined),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      g = (k: string) => String(f.get(k) ?? "");
    setBusy(true);
    setError("");
    try {
      await save({
        data: {
          ...(edit?.id ? { id: edit.id } : {}),
          name: g("name"),
          first_name: g("first_name"),
          phone: g("phone"),
          email: g("email"),
          city: g("city"),
          address: g("address"),
          notes: g("notes"),
        },
      });
      await qc.invalidateQueries({ queryKey: ["my-immo"] });
      setEdit(undefined);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }
  const field = (k: string, label: string, type = "text", req = false) => (
    <div>
      <Label htmlFor={`cl-${k}`}>
        {label}
        {req ? " *" : ""}
      </Label>
      <Input
        id={`cl-${k}`}
        name={k}
        type={type}
        required={req}
        defaultValue={String(cell(edit ?? null, k) ?? "")}
        className="mt-1"
      />
    </div>
  );
  return (
    <>
      <ListPanel
        title="Mes clients vendeurs & acquéreurs"
        add="Nouveau client"
        onAdd={() => {
          setError("");
          setEdit(null);
        }}
        rows={d.clients}
        onEdit={(r) => {
          setError("");
          setEdit(r);
        }}
        note="Vos clients sont aussi visibles par la direction de l'agence."
        cols={[
          {
            key: "n",
            label: "Nom",
            render: (r) => (
              <span className="font-medium">
                {[r.first_name, r.name].filter(Boolean).join(" ")}
              </span>
            ),
          },
          { key: "t", label: "Téléphone", render: (r) => txt(r.phone) },
          { key: "e", label: "Email", render: (r) => txt(r.email) },
          { key: "v", label: "Ville", render: (r) => txt(r.city) },
          { key: "o", label: "Projet / notes", render: (r) => txt(r.notes) },
        ]}
      />
      <Dialog open={edit !== undefined} onOpenChange={(o) => !o && setEdit(undefined)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{edit ? "Modifier le client" : "Nouveau client"}</DialogTitle>
            <DialogDescription>
              Vendeur ou acquéreur : précisez son projet dans les notes (budget, critères,
              financement).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {field("name", "Nom", "text", true)}
              {field("first_name", "Prénom")}
              {field("phone", "Téléphone", "tel")}
              {field("email", "Email", "email")}
              {field("city", "Ville")}
              {field("address", "Adresse")}
            </div>
            <div>
              <Label htmlFor="cl-notes">Projet / notes</Label>
              <Textarea
                id="cl-notes"
                name="notes"
                rows={3}
                defaultValue={String(cell(edit ?? null, "notes") ?? "")}
                className="mt-1"
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEdit(undefined)}>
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

/** Zone de signature au doigt ou à la souris. */
export function SignaturePad({ onChange }: { onChange: (png: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null),
    drawing = useRef(false),
    drawn = useRef(false);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#192659";
  }, []);
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = ref.current!,
      r = c.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * c.width,
      y: ((e.clientY - r.top) / r.height) * c.height,
    };
  };
  return (
    <div>
      <canvas
        ref={ref}
        width={600}
        height={200}
        aria-label="Zone de signature du visiteur"
        className="w-full touch-none rounded-md border bg-white"
        onPointerDown={(e) => {
          drawing.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = pos(e),
            ctx = ref.current!.getContext("2d")!;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const p = pos(e),
            ctx = ref.current!.getContext("2d")!;
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          drawn.current = true;
        }}
        onPointerUp={() => {
          drawing.current = false;
          if (drawn.current) onChange(ref.current!.toDataURL("image/png"));
        }}
      />
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="mt-1"
        onClick={() => {
          const c = ref.current!,
            ctx = c.getContext("2d")!;
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, c.width, c.height);
          drawn.current = false;
          onChange("");
        }}
      >
        <Eraser />
        Effacer
      </Button>
    </div>
  );
}

function VisitSlips({ d }: { d: Data }) {
  const sign = useServerFn(signVisitSlip),
    feedback = useServerFn(saveVisitFeedback),
    getSig = useServerFn(getVisitSlipSignature),
    qc = useQueryClient();
  const [png, setPng] = useState(""),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [error, setError] = useState(""),
    [padKey, setPadKey] = useState(0);
  const [fb, setFb] = useState<Row | null>(null),
    [sig, setSig] = useState<string | null>(null);
  const dictate = useServerFn(dictateVisitFeedback);
  const [fv, setFv] = useState({ interest: "3", positive: "", negative: "", price: "" }),
    [dictBusy, setDictBusy] = useState(false),
    [dictMsg, setDictMsg] = useState("");
  useEffect(() => {
    if (fb)
      setFv({
        interest: String(fb.feedback_interest ?? 3),
        positive: String(fb.feedback_positive ?? ""),
        negative: String(fb.feedback_negative ?? ""),
        price: String(fb.feedback_price ?? ""),
      });
    setDictMsg("");
  }, [fb]);
  const rec = useVoiceRecorder((audio) => {
    void (async () => {
      setDictBusy(true);
      setDictMsg("");
      try {
        const r = await dictate({
          data: {
            audio: await blobToBase64(audio),
            mime: audio.type as "audio/webm" | "audio/ogg" | "audio/mp4" | "audio/wav",
          },
        });
        setFv((v) => ({
          interest: r.interest ? String(r.interest) : v.interest,
          positive: r.positive || v.positive,
          negative: r.negative || v.negative,
          price: r.price || v.price,
        }));
        setDictMsg(
          "Champs remplis par l'IA : relisez et corrigez, puis cliquez sur « Valider le compte rendu ».",
        );
      } catch (e) {
        setDictMsg(errMsg(e));
      } finally {
        setDictBusy(false);
      }
    })();
  });
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form),
      g = (k: string) => String(f.get(k) ?? "");
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const made = await sign({
        data: {
          ...(g("mandate") ? { mandateId: g("mandate") } : {}),
          visitorName: g("name"),
          visitorPhone: g("phone"),
          visitorEmail: g("email"),
          propertyLabel: g("label"),
          signaturePng: png,
          consent: f.get("consent") === "on",
        },
      });
      try {
        const bytes = await visitSlipPdf({
          agency: {
            name: String(d.company["name"] ?? ""),
            info: String(d.company["address"] ?? ""),
          },
          negotiator: String(d.negotiator.name ?? ""),
          visitedAt: String(
            (made as { visited_at?: string } | undefined)?.visited_at ?? new Date().toISOString(),
          ),
          visitor: { name: g("name"), phone: g("phone"), email: g("email") },
          property: String(
            (made as { property_label?: string } | undefined)?.property_label ?? g("label"),
          ),
          signaturePng: png,
        });
        savePdf(bytes, `bon-de-visite-${g("name").replace(/\W+/g, "-")}.pdf`);
      } catch {
        /* le bon est enregistré : le PDF se retélécharge depuis la liste */
      }
      form.reset();
      setPng("");
      setPadKey((k) => k + 1);
      setMsg("Bon de visite signé et enregistré : le PDF est téléchargé.");
      await qc.invalidateQueries({ queryKey: ["my-immo"] });
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }
  async function saveFb(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!fb) return;
    const f = new FormData(e.currentTarget),
      g = (k: string) => String(f.get(k) ?? "");
    try {
      await feedback({
        data: {
          id: fb.id,
          interest: Number(g("interest")),
          positive: g("positive"),
          negative: g("negative"),
          price: g("price"),
        },
      });
      await qc.invalidateQueries({ queryKey: ["my-immo"] });
      setFb(null);
    } catch (err) {
      setError(errMsg(err));
    }
  }
  return (
    <div className="space-y-5">
      <Panel title="Faire signer un bon de visite">
        <form onSubmit={submit} className="space-y-4 p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="bv-m">Bien visité (mandat)</Label>
              <select id="bv-m" name="mandate" className="native-select mt-1 w-full">
                <option value="">— Bien hors mandat (préciser ci-dessous) —</option>
                {d.mandates.map((m) => (
                  <option key={m.id} value={m.id}>
                    {[m.ref, m.property_type, m.city].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="bv-l">Désignation du bien (si hors mandat)</Label>
              <Input id="bv-l" name="label" className="mt-1" />
            </div>
            <div>
              <Label htmlFor="bv-n">Nom du visiteur *</Label>
              <Input id="bv-n" name="name" required className="mt-1" />
            </div>
            <div>
              <Label htmlFor="bv-t">Téléphone</Label>
              <Input id="bv-t" name="phone" type="tel" className="mt-1" />
            </div>
            <div>
              <Label htmlFor="bv-e">Email</Label>
              <Input id="bv-e" name="email" type="email" className="mt-1" />
            </div>
          </div>
          <label className="flex gap-2 text-sm">
            <input type="checkbox" name="consent" required className="mt-1 h-4 w-4" />
            <span>
              Je reconnais avoir visité ce bien par l'intermédiaire de l'agence et m'engage à ne pas
              traiter son acquisition directement avec le propriétaire ou par un autre intermédiaire
              pendant la durée du mandat.
            </span>
          </label>
          <div>
            <Label>Signature du visiteur *</Label>
            <SignaturePad key={padKey} onChange={setPng} />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {msg && (
            <p role="status" className="text-sm text-success">
              {msg}
            </p>
          )}
          <Button type="submit" disabled={busy || !png}>
            {busy ? "Enregistrement…" : "Valider le bon de visite"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Mention à faire valider par votre conseil juridique. Une fois signé, le bon ne peut plus
            être modifié ; seul le compte rendu se complète.
          </p>
        </form>
      </Panel>
      <Panel title={`Mes bons de visite (${d.slips.length})`}>
        {d.slips.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">Aucun bon de visite.</p>
        ) : (
          <DataTable
            rows={d.slips}
            cols={[
              { key: "d", label: "Visite", render: (r) => dayTime(r.visited_at) },
              {
                key: "v",
                label: "Visiteur",
                render: (r) => <span className="font-medium">{txt(r.visitor_name)}</span>,
              },
              { key: "b", label: "Bien", render: (r) => txt(cell(r, "property_label")) },
              {
                key: "i",
                label: "Intérêt",
                render: (r) =>
                  r.feedback_interest ? (
                    `${r.feedback_interest}/5`
                  ) : (
                    <span className="text-muted-foreground">Compte rendu à faire</span>
                  ),
              },
              {
                key: "a",
                label: "",
                render: (r) => (
                  <div className="flex gap-1">
                    <Button size="sm" variant="outline" onClick={() => setFb(r)}>
                      Compte rendu
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try {
                          await openPdf(
                            async () => {
                              const png = (await getSig({ data: { id: r.id } })).signaturePng;
                              const bytes = await visitSlipPdf({
                                agency: {
                                  name: String(d.company["name"] ?? ""),
                                  info: String(d.company["address"] ?? ""),
                                },
                                negotiator: String(d.negotiator.name ?? ""),
                                visitedAt: String(r.visited_at),
                                visitor: {
                                  name: String(r.visitor_name ?? ""),
                                  phone: String(r.visitor_phone ?? ""),
                                  email: String(r.visitor_email ?? ""),
                                },
                                property: String(cell(r, "property_label") ?? ""),
                                signaturePng: png,
                                feedback: {
                                  interest: Number(r.feedback_interest ?? 0) || null,
                                  positive: String(r.feedback_positive ?? ""),
                                  negative: String(r.feedback_negative ?? ""),
                                  price: String(r.feedback_price ?? ""),
                                },
                              });
                              return bytes;
                            },
                            `bon-de-visite-${String(r.visitor_name ?? "").replace(/\W+/g, "-")}.pdf`,
                          );
                        } catch (e) {
                          setError(errMsg(e));
                        }
                      }}
                    >
                      Télécharger PDF
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        try {
                          setSig((await getSig({ data: { id: r.id } })).signaturePng);
                        } catch (e) {
                          setError(errMsg(e));
                        }
                      }}
                    >
                      Signature
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        )}
      </Panel>
      <Dialog open={fb !== null} onOpenChange={(o) => !o && setFb(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Compte rendu de visite</DialogTitle>
            <DialogDescription>
              {fb ? `${fb.visitor_name} · ${dayTime(fb.visited_at)}` : ""} — à transmettre au
              vendeur.
            </DialogDescription>
          </DialogHeader>
          {fb && (
            <form onSubmit={saveFb} className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 p-2">
                {rec.recording ? (
                  <Button type="button" variant="destructive" onClick={rec.stop}>
                    Arrêter ({rec.seconds}s)
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={dictBusy}
                    onClick={() => void rec.start()}
                  >
                    {dictBusy ? "Analyse en cours…" : "Dicter le compte rendu"}
                  </Button>
                )}
                <span className="text-xs text-muted-foreground">
                  Parlez librement : l'IA remplit les champs, vous relisez avant de valider.
                </span>
                {rec.error && <span className="text-xs text-destructive">{rec.error}</span>}
                {dictMsg && (
                  <span role="status" className="w-full text-xs">
                    {dictMsg}
                  </span>
                )}
              </div>
              <div>
                <Label htmlFor="fb-i">Intérêt du visiteur (1 à 5) *</Label>
                <Input
                  id="fb-i"
                  name="interest"
                  type="number"
                  min={1}
                  max={5}
                  required
                  value={fv.interest}
                  onChange={(e) => setFv({ ...fv, interest: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="fb-p">Points positifs</Label>
                <Textarea
                  id="fb-p"
                  name="positive"
                  rows={2}
                  value={fv.positive}
                  onChange={(e) => setFv({ ...fv, positive: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="fb-n">Points négatifs / freins</Label>
                <Textarea
                  id="fb-n"
                  name="negative"
                  rows={2}
                  value={fv.negative}
                  onChange={(e) => setFv({ ...fv, negative: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="fb-pr">Avis sur le prix</Label>
                <Input
                  id="fb-pr"
                  name="price"
                  value={fv.price}
                  onChange={(e) => setFv({ ...fv, price: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setFb(null)}>
                  Annuler
                </Button>
                <Button type="submit">Valider le compte rendu</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={sig !== null} onOpenChange={(o) => !o && setSig(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Signature du visiteur</DialogTitle>
            <DialogDescription>Signature enregistrée lors de la visite.</DialogDescription>
          </DialogHeader>
          {sig && (
            <img
              src={sig}
              alt="Signature du visiteur"
              className="w-full rounded-md border bg-white"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Me({ d }: { d: Data }) {
  const add = useServerFn(saveMyTrip),
    del = useServerFn(deleteMyTrip),
    qc = useQueryClient();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const n = d.negotiator,
    hours = num(n.training_hours_done),
    left = Math.max(0, 42 - hours);
  const year = String(new Date().getFullYear());
  const kmYear = d.trips
    .filter((t) => String(t.trip_date ?? "").startsWith(year))
    .reduce((s, t) => s + num(t.km), 0);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form),
      g = (k: string) => String(f.get(k) ?? "");
    setBusy(true);
    setError("");
    try {
      await add({
        data: {
          tripDate: g("date"),
          purpose: g("purpose"),
          km: Number(g("km")),
          ...(g("mandate") ? { mandateId: g("mandate") } : {}),
        },
      });
      form.reset();
      await qc.invalidateQueries({ queryKey: ["my-immo"] });
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }
  const info = (label: string, value: ReactNode) => (
    <div className="rounded-lg border p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-semibold">{value}</p>
    </div>
  );
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {info("Carte T / attestation", txt(n.cci_attestation))}
        {info(
          "Validité de l'attestation",
          n.cci_expires_on ? day(n.cci_expires_on) : "À renseigner par l'agence",
        )}
        {info(
          "Formation continue",
          `${hours} h faites · ${left} h restantes sur 42 h${n.training_period_end ? ` (avant le ${day(n.training_period_end)})` : ""}`,
        )}
      </div>
      <Panel title={`Mes trajets de visite · ${kmYear.toLocaleString("fr-FR")} km en ${year}`}>
        <form onSubmit={submit} className="grid gap-3 p-4 sm:grid-cols-5 sm:items-end">
          <div>
            <Label htmlFor="tr-d">Date *</Label>
            <Input
              id="tr-d"
              name="date"
              type="date"
              required
              defaultValue={new Date().toISOString().slice(0, 10)}
              className="mt-1"
            />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="tr-p">Motif *</Label>
            <Input
              id="tr-p"
              name="purpose"
              required
              placeholder="Visite, estimation, état des lieux…"
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="tr-k">Km aller-retour *</Label>
            <Input
              id="tr-k"
              name="km"
              type="number"
              min={0.1}
              step="0.1"
              required
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="tr-m">Mandat</Label>
            <select id="tr-m" name="mandate" className="native-select mt-1 w-full">
              <option value="">—</option>
              {d.mandates.map((m) => (
                <option key={m.id} value={m.id}>
                  {String(m.ref)}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" disabled={busy} className="sm:col-span-5 sm:justify-self-start">
            <Plus />
            Ajouter le trajet
          </Button>
          {error && (
            <p role="alert" className="text-sm text-destructive sm:col-span-5">
              {error}
            </p>
          )}
        </form>
        {d.trips.length > 0 && (
          <DataTable
            rows={d.trips}
            cols={[
              { key: "d", label: "Date", render: (r) => day(r.trip_date) },
              { key: "p", label: "Motif", render: (r) => txt(r.purpose) },
              {
                key: "m",
                label: "Mandat",
                render: (r) => txt(d.mandates.find((m) => m.id === r.mandate_id)?.ref),
              },
              {
                key: "k",
                label: "Km",
                align: "right",
                render: (r) => num(r.km).toLocaleString("fr-FR"),
              },
              {
                key: "x",
                label: "",
                render: (r) => (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      if (!window.confirm("Supprimer ce trajet ?")) return;
                      try {
                        await del({ data: { id: r.id } });
                        await qc.invalidateQueries({ queryKey: ["my-immo"] });
                      } catch (e) {
                        setError(errMsg(e));
                      }
                    }}
                  >
                    Supprimer
                  </Button>
                ),
              },
            ]}
          />
        )}
        <p className="p-4 text-xs text-muted-foreground">
          Le montant des indemnités kilométriques dépend de la puissance fiscale du véhicule : il
          est calculé par l'agence ou votre comptable.
        </p>
      </Panel>
    </div>
  );
}

function savePdf(bytes: Uint8Array, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(a.href);
  }, 4000);
}
