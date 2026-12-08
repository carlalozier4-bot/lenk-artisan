import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarPlus, Download, Plus, Trash2 } from "lucide-react";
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
import { DataTable, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import { useAutoRefs } from "./AutoModule";
import { useAutoSettings } from "./AutoViews";
import { AppointmentDialog, type ApptDraft } from "./GarageAgenda";
import { ClientVehiclePicker, carLabel, errMsg, selectCls } from "./GarageShared";
import {
  deleteGarageQuote,
  invoiceGarageQuote,
  listGarageQuotes,
  saveGarageQuote,
  type GarageQuote,
} from "@/lib/garage.functions";
import {
  ingredientsLine,
  LINE_KIND_LABEL,
  lineTotal,
  parisToday,
  PRESETS,
  presetLines,
  quoteTotals,
  RATE_LABEL,
  RATES_FOR,
  rateFor,
  type LineKind,
  type QuoteLine,
  type RateCode,
  type Workshop,
} from "@/lib/garage";
import { DEFAULT_AUTO_SETTINGS, type AutoSettings } from "@/lib/auto";
import { eur } from "@/lib/fmt";
import type { Company } from "@/types/btp";

type Editable = Omit<
  GarageQuote,
  | "id"
  | "ref"
  | "created_at"
  | "invoice_ref"
  | "invoiced_on"
  | "total_ht"
  | "total_vat"
  | "total_ttc"
> & {
  id?: string;
  ref?: string;
  invoice_ref?: string;
};
const STATUS_TONE: Record<string, "success" | "warning" | "danger" | "info"> = {
  Brouillon: "info",
  Envoyé: "warning",
  Accepté: "success",
  Refusé: "danger",
  Facturé: "success",
};
const day = (v: unknown) =>
  v ? new Date(`${String(v).slice(0, 10)}T00:00:00`).toLocaleDateString("fr-FR") : "—";

function blank(workshop: Workshop): Editable {
  return {
    workshop,
    client_id: null,
    client_name: "",
    customer_vehicle_id: null,
    vehicle_label: "",
    mileage: null,
    issued_on: parisToday(),
    valid_until: null,
    status: "Brouillon",
    lines: [],
    insurer: "",
    claim_ref: "",
    expert: "",
    deductible: null,
    notes: "",
  };
}

function LinesEditor({
  lines,
  setLines,
  workshop,
  s,
  readOnly,
}: {
  lines: QuoteLine[];
  setLines: (l: QuoteLine[]) => void;
  workshop: Workshop;
  s: AutoSettings;
  readOnly: boolean;
}) {
  const rates = RATES_FOR[workshop];
  const add = (kind: LineKind) => {
    const rate: RateCode | undefined =
      kind === "mo" ? rates[0] : kind === "peinture" ? "Peinture" : undefined;
    setLines([
      ...lines,
      {
        kind,
        label: kind === "ingredients" ? "Ingrédients peinture" : "",
        qty: kind === "mo" || kind === "peinture" ? 1 : 1,
        unit_price: rate ? rateFor(s, rate) : kind === "ingredients" ? s.paint_ingredients_rate : 0,
        ...(rate ? { rate } : {}),
      },
    ]);
  };
  const set = (i: number, patch: Partial<QuoteLine>) =>
    setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const numIn = (v: string) => Number(v.replace(",", ".")) || 0;
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-1">Type</th>
              <th>Désignation</th>
              <th>Réf.</th>
              <th>Taux</th>
              <th className="w-20">Qté / h</th>
              <th className="w-24">P.U. HT</th>
              <th className="w-16">Remise %</th>
              <th className="text-right">Total HT</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i} className="border-t align-top">
                <td className="py-1 pr-1 text-xs">{LINE_KIND_LABEL[l.kind]}</td>
                <td className="pr-1">
                  <Input
                    aria-label="Désignation"
                    className="min-w-[240px]"
                    value={l.label}
                    disabled={readOnly}
                    onChange={(e) => set(i, { label: e.target.value })}
                  />
                </td>
                <td className="pr-1">
                  {l.kind === "piece" ? (
                    <Input
                      aria-label="Référence"
                      className="w-24"
                      value={l.ref ?? ""}
                      disabled={readOnly}
                      onChange={(e) => set(i, { ref: e.target.value })}
                    />
                  ) : null}
                </td>
                <td className="pr-1">
                  {l.kind === "mo" || l.kind === "peinture" ? (
                    <select
                      aria-label="Taux horaire"
                      className={`${selectCls} w-36`}
                      value={l.rate ?? ""}
                      disabled={readOnly}
                      onChange={(e) => {
                        const rate = e.target.value as RateCode;
                        set(i, { rate, unit_price: rateFor(s, rate) });
                      }}
                    >
                      {(l.kind === "peinture" ? (["Peinture"] as RateCode[]) : rates).map((r) => (
                        <option key={r} value={r}>
                          {RATE_LABEL[r]}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </td>
                <td className="pr-1">
                  <Input
                    aria-label="Quantité"
                    inputMode="decimal"
                    value={String(l.qty)}
                    disabled={readOnly}
                    onChange={(e) => set(i, { qty: numIn(e.target.value) })}
                  />
                </td>
                <td className="pr-1">
                  <Input
                    aria-label="Prix unitaire HT"
                    inputMode="decimal"
                    value={String(l.unit_price)}
                    disabled={readOnly}
                    onChange={(e) => set(i, { unit_price: numIn(e.target.value) })}
                  />
                </td>
                <td className="pr-1">
                  <Input
                    aria-label="Remise"
                    inputMode="decimal"
                    value={String(l.discount ?? "")}
                    disabled={readOnly}
                    onChange={(e) => {
                      const d = numIn(e.target.value);
                      const next = { ...l };
                      if (d) next.discount = Math.min(100, d);
                      else delete next.discount;
                      setLines(lines.map((x, j) => (j === i ? next : x)));
                    }}
                  />
                </td>
                <td className="whitespace-nowrap py-2 text-right">{eur(lineTotal(l))}</td>
                <td>
                  {!readOnly && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Supprimer la ligne"
                      onClick={() => setLines(lines.filter((_, j) => j !== i))}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => add("mo")}>
            <Plus /> Main-d'œuvre
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => add("piece")}>
            <Plus /> Pièce
          </Button>
          {workshop === "Carrosserie" && (
            <>
              <Button type="button" size="sm" variant="outline" onClick={() => add("peinture")}>
                <Plus /> Peinture
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const ing = ingredientsLine(lines, s);
                  if (!ing) return window.alert("Ajoutez d'abord des heures de peinture.");
                  setLines([...lines.filter((l) => l.kind !== "ingredients"), ing]);
                }}
              >
                Calculer les ingrédients
              </Button>
            </>
          )}
          <Button type="button" size="sm" variant="outline" onClick={() => add("forfait")}>
            <Plus /> Forfait
          </Button>
          <select
            aria-label="Ajouter une prestation courante"
            className={`${selectCls} w-64`}
            value=""
            onChange={(e) => {
              const p = PRESETS[workshop].find((x) => x.label === e.target.value);
              if (!p) return;
              const merged = [...lines, ...presetLines(p, s)].filter(
                (l) => l.kind !== "ingredients",
              );
              const ing = ingredientsLine(merged, s);
              setLines(ing ? [...merged, ing] : merged);
            }}
          >
            <option value="">+ Prestation courante…</option>
            {PRESETS[workshop].map((p) => (
              <option key={p.label}>{p.label}</option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

/** Devis mécanique ou carrosserie : lignes chiffrées avec les taux horaires du garage, PDF, rendez-vous, facture. */
export function GarageQuotes({ company, workshop }: { company: Company; workshop: Workshop }) {
  const list = useServerFn(listGarageQuotes),
    save = useServerFn(saveGarageQuote),
    invoice = useServerFn(invoiceGarageQuote),
    remove = useServerFn(deleteGarageQuote),
    qc = useQueryClient();
  const quotes = useQuery({
    queryKey: ["garage-quotes", company.id, workshop],
    queryFn: () => list({ data: { companyId: company.id, workshop } }),
  });
  const refs = useAutoRefs(company.id, ["auto_parties", "auto_customer_vehicles"]);
  const settings = useAutoSettings(company.id);
  const s = settings.data ?? DEFAULT_AUTO_SETTINGS;
  const [edit, setEdit] = useState<Editable | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [msg, setMsg] = useState(""),
    [appt, setAppt] = useState<ApptDraft | null>(null);
  const rows = useMemo(() => quotes.data ?? [], [quotes.data]);
  const month = parisToday().slice(0, 7);
  const readOnly = edit?.status === "Facturé";
  const totals = edit ? quoteTotals(edit.lines, s.garage_vat_rate) : null;
  const refresh = () => qc.invalidateQueries({ queryKey: ["garage-quotes", company.id] });

  async function persist(status?: Editable["status"]): Promise<GarageQuote | null> {
    if (!edit) return null;
    setBusy(true);
    setError("");
    try {
      const saved = await save({
        data: {
          companyId: company.id,
          ...(edit.id ? { id: edit.id } : {}),
          values: {
            workshop: edit.workshop,
            client_id: edit.client_id,
            client_name: edit.client_name,
            customer_vehicle_id: edit.customer_vehicle_id,
            vehicle_label: edit.vehicle_label,
            mileage: edit.mileage,
            issued_on: edit.issued_on,
            valid_until: edit.valid_until,
            status: (status ?? edit.status) as "Brouillon",
            lines: edit.lines,
            insurer: edit.insurer,
            claim_ref: edit.claim_ref,
            expert: edit.expert,
            deductible: edit.deductible,
            notes: edit.notes,
          },
        },
      });
      setEdit({ ...saved });
      await refresh();
      return saved;
    } catch (e) {
      setError(errMsg(e));
      return null;
    } finally {
      setBusy(false);
    }
  }
  async function pdf(q: GarageQuote, kind: "devis" | "facture") {
    try {
      const { buildGarageQuotePdf } = await import("@/lib/garage-pdf");
      const client = refs.data?.auto_parties?.find((p) => p.id === q.client_id);
      const bytes = await buildGarageQuotePdf({ kind, company, settings: s, quote: q, client });
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${kind === "facture" ? q.invoice_ref : q.ref}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      window.alert(errMsg(e));
    }
  }
  async function bill() {
    if (!edit?.id) return;
    if (
      !window.confirm(
        "Facturer ce devis ? La facture reçoit un numéro définitif et ne pourra plus être modifiée.",
      )
    )
      return;
    const saved = await persist("Accepté");
    if (!saved) return;
    setBusy(true);
    try {
      const inv = await invoice({ data: { companyId: company.id, id: saved.id } });
      setEdit({ ...inv });
      await refresh();
      setMsg(`Facture ${inv.invoice_ref} émise.`);
      await pdf(inv, "facture");
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function del() {
    if (!edit?.id || !window.confirm("Supprimer ce devis ?")) return;
    try {
      await remove({ data: { companyId: company.id, id: edit.id } });
      setEdit(null);
      await refresh();
    } catch (e) {
      setError(errMsg(e));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        pole="Atelier client"
        title={`Devis ${workshop.toLowerCase()}`}
        description={
          workshop === "Carrosserie"
            ? "Tôlerie, peinture et ingrédients chiffrés avec vos taux horaires, assurance et franchise. Le devis accepté devient un rendez-vous, puis une facture numérotée."
            : "Main-d'œuvre (taux T1, T2, T3) et pièces chiffrées avec vos taux horaires. Le devis accepté devient un rendez-vous, puis une facture numérotée."
        }
        actions={
          <Button
            onClick={() => {
              setError("");
              setEdit(blank(workshop));
            }}
          >
            <Plus /> Nouveau devis
          </Button>
        }
      />
      <KpiGrid>
        <Kpi
          label="En attente de réponse"
          value={String(rows.filter((q) => q.status === "Envoyé").length)}
          tone="warning"
        />
        <Kpi
          label="Acceptés à réaliser"
          value={eur(
            rows.filter((q) => q.status === "Accepté").reduce((t, q) => t + q.total_ttc, 0),
          )}
        />
        <Kpi
          label="Facturé ce mois (TTC)"
          value={eur(
            rows
              .filter((q) => q.status === "Facturé" && String(q.invoiced_on).startsWith(month))
              .reduce((t, q) => t + q.total_ttc, 0),
          )}
          tone="success"
        />
        <Kpi
          label="Taux d'acceptation"
          value={(() => {
            const done = rows.filter((q) => ["Accepté", "Refusé", "Facturé"].includes(q.status));
            return done.length
              ? `${Math.round((done.filter((q) => q.status !== "Refusé").length / done.length) * 100)} %`
              : "—";
          })()}
        />
      </KpiGrid>
      {msg && (
        <p role="status" className="text-sm">
          {msg}
        </p>
      )}
      <Panel title="Devis et factures">
        {quotes.isPending ? (
          <p role="status">Chargement…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun devis pour l'instant.</p>
        ) : (
          <DataTable
            rows={rows}
            onRowClick={(q) => {
              setError("");
              setEdit({ ...q });
            }}
            cols={[
              {
                key: "ref",
                label: "N°",
                render: (q) => <span className="font-mono text-xs">{q.ref}</span>,
              },
              { key: "date", label: "Date", render: (q) => day(q.issued_on) },
              { key: "client", label: "Client", render: (q) => q.client_name },
              { key: "car", label: "Véhicule", render: (q) => q.vehicle_label || "—" },
              { key: "ttc", label: "Total TTC", align: "right", render: (q) => eur(q.total_ttc) },
              {
                key: "status",
                label: "Statut",
                render: (q) => <Status tone={STATUS_TONE[q.status] ?? "info"}>{q.status}</Status>,
              },
              { key: "inv", label: "Facture", render: (q) => q.invoice_ref || "—" },
            ]}
          />
        )}
      </Panel>

      <Dialog open={Boolean(edit)} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {edit?.invoice_ref
                ? `Facture ${edit.invoice_ref} (devis ${edit.ref})`
                : edit?.ref
                  ? `Devis ${edit.ref}`
                  : `Nouveau devis ${workshop.toLowerCase()}`}
            </DialogTitle>
            <DialogDescription>
              {readOnly
                ? "Facture émise : elle ne se modifie plus (faites un avoir si besoin)."
                : `Taux horaires HT : ${RATES_FOR[workshop].map((r) => `${RATE_LABEL[r]} ${eur(rateFor(s, r))}`).join(" · ")}. Modifiables dans Paramètres.`}
            </DialogDescription>
          </DialogHeader>
          {edit && (
            <div className="space-y-4">
              <ClientVehiclePicker
                companyId={company.id}
                refs={refs.data}
                clientId={edit.client_id ?? ""}
                vehicleId={edit.customer_vehicle_id ?? ""}
                disabled={readOnly}
                onChange={(c, v) => {
                  const car = refs.data?.auto_customer_vehicles?.find((x) => x.id === v);
                  setEdit({
                    ...edit,
                    client_id: c || null,
                    client_name: c === edit.client_id ? edit.client_name : "",
                    customer_vehicle_id: v || null,
                    vehicle_label: car ? carLabel(car) : "",
                    mileage: car?.mileage ? Number(car.mileage) : edit.mileage,
                  });
                }}
              />
              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <Label htmlFor="q-date">Date du devis</Label>
                  <Input
                    id="q-date"
                    type="date"
                    value={edit.issued_on}
                    disabled={readOnly}
                    onChange={(e) => setEdit({ ...edit, issued_on: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="q-valid">Valable jusqu'au</Label>
                  <Input
                    id="q-valid"
                    type="date"
                    value={edit.valid_until ?? ""}
                    disabled={readOnly}
                    placeholder={`${s.quote_validity_days} jours`}
                    onChange={(e) => setEdit({ ...edit, valid_until: e.target.value || null })}
                  />
                </div>
                <div>
                  <Label htmlFor="q-km">Kilométrage</Label>
                  <Input
                    id="q-km"
                    inputMode="numeric"
                    value={edit.mileage ?? ""}
                    disabled={readOnly}
                    onChange={(e) =>
                      setEdit({
                        ...edit,
                        mileage: e.target.value
                          ? Math.max(0, Math.trunc(Number(e.target.value) || 0))
                          : null,
                      })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="q-status">Statut</Label>
                  <select
                    id="q-status"
                    className={selectCls}
                    value={edit.status}
                    disabled={readOnly}
                    onChange={(e) => setEdit({ ...edit, status: e.target.value })}
                  >
                    {(readOnly ? ["Facturé"] : ["Brouillon", "Envoyé", "Accepté", "Refusé"]).map(
                      (x) => (
                        <option key={x}>{x}</option>
                      ),
                    )}
                  </select>
                </div>
              </div>
              <LinesEditor
                lines={edit.lines}
                setLines={(lines) => setEdit({ ...edit, lines })}
                workshop={workshop}
                s={s}
                readOnly={readOnly}
              />
              {workshop === "Carrosserie" && (
                <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-4">
                  <div>
                    <Label htmlFor="q-ins">Assureur</Label>
                    <Input
                      id="q-ins"
                      value={edit.insurer}
                      disabled={readOnly}
                      onChange={(e) => setEdit({ ...edit, insurer: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="q-claim">N° de sinistre</Label>
                    <Input
                      id="q-claim"
                      value={edit.claim_ref}
                      disabled={readOnly}
                      onChange={(e) => setEdit({ ...edit, claim_ref: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="q-exp">Expert</Label>
                    <Input
                      id="q-exp"
                      value={edit.expert}
                      disabled={readOnly}
                      onChange={(e) => setEdit({ ...edit, expert: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="q-ded">Franchise (€)</Label>
                    <Input
                      id="q-ded"
                      inputMode="decimal"
                      value={edit.deductible ?? ""}
                      disabled={readOnly}
                      onChange={(e) =>
                        setEdit({
                          ...edit,
                          deductible: e.target.value
                            ? Math.max(0, Number(e.target.value.replace(",", ".")) || 0)
                            : null,
                        })
                      }
                    />
                  </div>
                </div>
              )}
              <div>
                <Label htmlFor="q-notes">Remarques imprimées sur le devis</Label>
                <Textarea
                  id="q-notes"
                  rows={2}
                  value={edit.notes}
                  disabled={readOnly}
                  onChange={(e) => setEdit({ ...edit, notes: e.target.value })}
                />
              </div>
              {totals && (
                <div className="ml-auto grid max-w-sm gap-1 rounded-lg bg-muted/50 p-3 text-sm">
                  <p className="flex justify-between">
                    <span>Main-d'œuvre ({totals.hours.toLocaleString("fr-FR")} h)</span>
                    <span>{eur(totals.labour)}</span>
                  </p>
                  <p className="flex justify-between">
                    <span>Pièces et forfaits</span>
                    <span>{eur(totals.parts)}</span>
                  </p>
                  {workshop === "Carrosserie" && (
                    <p className="flex justify-between">
                      <span>Peinture et ingrédients</span>
                      <span>{eur(totals.paint)}</span>
                    </p>
                  )}
                  <p className="flex justify-between">
                    <span>Total HT</span>
                    <span>{eur(totals.ht)}</span>
                  </p>
                  <p className="flex justify-between">
                    <span>TVA {Math.round(s.garage_vat_rate * 1000) / 10} %</span>
                    <span>{eur(totals.vat)}</span>
                  </p>
                  <p className="flex justify-between font-semibold">
                    <span>Total TTC</span>
                    <span>{eur(totals.ttc)}</span>
                  </p>
                </div>
              )}
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {!readOnly && (
                  <Button disabled={busy} onClick={() => void persist()}>
                    Enregistrer
                  </Button>
                )}
                {edit.id && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void pdf(edit as GarageQuote, readOnly ? "facture" : "devis")}
                  >
                    <Download /> {readOnly ? "Facture PDF" : "Devis PDF"}
                  </Button>
                )}
                {edit.id && !readOnly && edit.status === "Brouillon" && (
                  <Button variant="outline" disabled={busy} onClick={() => void persist("Envoyé")}>
                    Marquer envoyé
                  </Button>
                )}
                {edit.id && !readOnly && ["Brouillon", "Envoyé"].includes(edit.status) && (
                  <Button variant="outline" disabled={busy} onClick={() => void persist("Accepté")}>
                    Accepté par le client
                  </Button>
                )}
                {edit.id && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      setAppt({
                        workshop,
                        client_id: edit.client_id,
                        customer_vehicle_id: edit.customer_vehicle_id,
                        quote_id: edit.id ?? null,
                        service: edit.lines
                          .filter((l) => l.kind === "mo" || l.kind === "forfait")
                          .map((l) => l.label)
                          .slice(0, 3)
                          .join(", "),
                      })
                    }
                  >
                    <CalendarPlus /> Prendre rendez-vous
                  </Button>
                )}
                {edit.id && !readOnly && edit.status !== "Refusé" && (
                  <Button variant="secondary" disabled={busy} onClick={() => void bill()}>
                    Facturer
                  </Button>
                )}
                {edit.id && !readOnly && (
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void del()}
                    className="ml-auto"
                  >
                    Supprimer
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <AppointmentDialog
        key={appt ? `q-${appt.quote_id}` : "closed"}
        company={company}
        draft={appt}
        onClose={() => setAppt(null)}
        onSaved={setMsg}
      />
    </div>
  );
}
