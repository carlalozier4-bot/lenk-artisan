import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BellRing, Copy, Euro, Lock, Send, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DataTable, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import { deletePayment, getPaymentHistory, getPaymentsBoard, recordPayment, savePaymentSettings, sendPaymentReminder } from "@/lib/hotel-payments.functions";
import { isOverdue, type PayState } from "@/lib/hotel-payments";
import { getOnlineSettings, saveOnlineSettings } from "@/lib/hotel-online.functions";
import { eur, fdate } from "@/lib/fmt";
import type { Company } from "@/types/btp";

type Board = Awaited<ReturnType<typeof getPaymentsBoard>>;
type Row = Board["rows"][number];
const METHODS = ["Virement", "Carte", "Chèque", "Espèces", "Chèques-vacances (ANCV)", "Lien de paiement", "Autre"] as const;
const tone = (s: PayState) => (isOverdue(s) ? "danger" : s === "acompte_a_regler" || s === "solde_a_regler" ? "warning" : s === "soldee" || s === "plateforme" || s === "gratuite" ? "success" : "info") as "danger" | "warning" | "success" | "info";
const ACCESS = { complet: "Accès complet", resume: "Résumé seulement", bloque: "Bloqué" } as const;

/** Impayés & relances : acomptes et soldes des séjours, accès du voyageur à sa page « Mon séjour », relances. */
export function HotelPayments({ company }: { company: Company }) {
  const board = useServerFn(getPaymentsBoard), qc = useQueryClient();
  const q = useQuery({ queryKey: ["hotel-payments", company.id], queryFn: () => board({ data: { companyId: company.id } }), retry: false });
  const [open, setOpen] = useState<Row | null>(null), [message, setMessage] = useState(""), [filter, setFilter] = useState<"suivi" | "tous">("suivi");
  const remind = useServerFn(sendPaymentReminder);
  const refresh = () => qc.invalidateQueries({ queryKey: ["hotel-payments", company.id] });
  const rows = (q.data?.rows ?? []).filter((r) => (filter === "tous" ? true : r.plan.state !== "soldee" && r.plan.state !== "plateforme" && r.plan.state !== "gratuite"));
  const copy = async (r: Row) => { try { await navigator.clipboard.writeText(r.link); setMessage(`Lien « Mon séjour » de ${r.guest_name} copié.`); } catch { setMessage(r.link); } };
  const sendReminder = async (r: Row) => { setMessage(""); try { await remind({ data: { companyId: company.id, bookingId: r.id } }); setMessage(`Relance envoyée à ${r.guest_name}.`); await refresh(); } catch (e) { setMessage(e instanceof Error ? e.message : "Relance impossible"); } };
  return (
    <>
      <PageHeader pole={company.name} title="Impayés & relances" description="Chaque séjour direct a un acompte et un solde. Tant que le paiement n'est pas reçu, le voyageur ne voit pas les informations d'arrivée sur sa page « Mon séjour »." />
      {q.isPending && <p role="status">Chargement…</p>}
      {q.error && <p role="alert">Les paiements n'ont pas pu être chargés.</p>}
      {q.data && (
        <>
          <KpiGrid>
            <Kpi label="Reste à encaisser" value={eur(q.data.totals.toCollect)} icon={Euro} hint="Séjours directs, hors plateformes" />
            <Kpi label="En retard" value={eur(q.data.totals.overdue)} tone={q.data.totals.overdue > 0 ? "danger" : "success"} hint={`${q.data.totals.overdueCount} séjour(s)`} />
            <Kpi label="Paiements attendus" value={String(q.data.totals.unpaidCount)} tone={q.data.totals.unpaidCount ? "warning" : "success"} hint="Acompte ou solde à régler" />
            <Kpi label="Accès bloqués" value={String(q.data.rows.filter((r) => r.access === "bloque").length)} icon={Lock} hint="Le voyageur ne voit pas son séjour" />
          </KpiGrid>
          {message && <p role="status" className="mb-3 rounded-md border bg-card p-2 text-sm">{message}</p>}
          <Panel title="Séjours à suivre" subtitle="Acompte, solde, et ce que le voyageur peut voir" actions={<div className="flex gap-1"><Button size="sm" variant={filter === "suivi" ? "default" : "outline"} onClick={() => setFilter("suivi")}>À suivre</Button><Button size="sm" variant={filter === "tous" ? "default" : "outline"} onClick={() => setFilter("tous")}>Tous</Button></div>}>
            <DataTable<Row>
              rows={rows}
              cols={[
                { key: "r", label: "Réservation", render: (r) => <><span className="font-medium">{r.guest_name}</span><div className="text-xs text-muted-foreground">{r.ref} · {r.unit_name}</div></> },
                { key: "d", label: "Séjour", render: (r) => `${fdate(r.arrival)} → ${fdate(r.departure)}` },
                { key: "t", label: "Total", align: "right", render: (r) => eur(r.plan.total) },
                { key: "p", label: "Reçu", align: "right", render: (r) => eur(r.plan.paid) },
                { key: "s", label: "État", render: (r) => <><Status tone={tone(r.plan.state)}>{r.label}</Status>{r.plan.overdueDays > 0 && <div className="mt-1 text-xs text-destructive">{r.plan.overdueDays} j de retard</div>}{r.plan.payNow > 0 && <div className="mt-1 text-xs text-muted-foreground">À régler : {eur(r.plan.payNow)}</div>}</> },
                { key: "a", label: "Accès voyageur", render: (r) => <span className="flex items-center gap-1 text-xs">{r.access === "complet" ? <ShieldCheck className="h-3.5 w-3.5 text-success" /> : <Lock className="h-3.5 w-3.5 text-muted-foreground" />}{ACCESS[r.access]}</span> },
                { key: "x", label: "", render: (r) => (
                  <div className="flex flex-wrap justify-end gap-1">
                    <Button size="sm" onClick={() => setOpen(r)}><Euro />Paiement</Button>
                    {r.plan.payNow > 0 && <Button size="sm" variant="outline" onClick={() => void sendReminder(r)} title={r.guest_email ? "Relancer par e-mail" : "Pas d'e-mail dans la fiche voyageur"} disabled={!r.guest_email}><BellRing />Relancer</Button>}
                    <Button size="sm" variant="ghost" onClick={() => void copy(r)} title="Copier le lien « Mon séjour »"><Copy />Lien</Button>
                  </div>
                ) },
              ]}
            />
            {rows.length === 0 && <p className="p-4 text-sm text-muted-foreground">Aucun séjour à suivre pour l'instant.</p>}
          </Panel>
          {open && <PaymentDialog row={open} companyId={company.id} onClose={() => setOpen(null)} onDone={async () => { await refresh(); }} />}
          <OnlineBooking companyId={company.id} />
          <PaymentRules key={JSON.stringify(q.data.settings)} companyId={company.id} initial={q.data.settings} onSaved={refresh} />
        </>
      )}
    </>
  );
}

function PaymentDialog({ row, companyId, onClose, onDone }: { row: Row; companyId: string; onClose: () => void; onDone: () => Promise<void> }) {
  const pay = useServerFn(recordPayment), del = useServerFn(deletePayment), hist = useServerFn(getPaymentHistory), qc = useQueryClient();
  const h = useQuery({ queryKey: ["hotel-pay-history", row.id], queryFn: () => hist({ data: { companyId, bookingId: row.id } }) });
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setErr("");
    const f = new FormData(e.currentTarget);
    try {
      await pay({ data: { companyId, bookingId: row.id, amount: Number(String(f.get("amount")).replace(",", ".")), paidOn: String(f.get("paid_on")), method: String(f.get("method")) as (typeof METHODS)[number], note: String(f.get("note") ?? "") } });
      await qc.invalidateQueries({ queryKey: ["hotel-pay-history", row.id] }); await onDone(); onClose();
    } catch (x) { setErr(x instanceof Error ? x.message : "Paiement non enregistré"); } finally { setBusy(false); }
  }
  async function remove(id: string) { setBusy(true); try { await del({ data: { companyId, bookingId: row.id, paymentId: id } }); await qc.invalidateQueries({ queryKey: ["hotel-pay-history", row.id] }); await onDone(); } catch (x) { setErr(x instanceof Error ? x.message : "Suppression impossible"); } finally { setBusy(false); } }
  return (
    <div role="dialog" aria-modal="true" aria-label="Enregistrer un paiement" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[90vh] w-full max-w-md overflow-auto rounded-lg border bg-background p-5 shadow-xl">
        <h2 className="text-lg font-semibold">{row.guest_name} · {row.ref}</h2>
        <p className="text-sm text-muted-foreground">Total {eur(row.plan.total)} · reçu {eur(row.plan.paid)} · reste {eur(row.plan.remaining)}</p>
        {(h.data?.length ?? 0) > 0 && <ul className="mt-3 divide-y rounded-md border text-sm">{h.data!.map((p) => <li key={p.id} className="flex items-center justify-between gap-2 p-2"><span>{fdate(p.paid_on)} · {p.method}{p.note ? ` · ${p.note}` : ""}</span><span className="flex items-center gap-2"><strong>{eur(p.amount)}</strong><button type="button" aria-label="Supprimer ce paiement" className="text-muted-foreground hover:text-destructive" disabled={busy} onClick={() => void remove(p.id)}><Trash2 className="h-4 w-4" /></button></span></li>)}</ul>}
        <form onSubmit={submit} className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="pay-amount">Montant reçu (€)</Label><Input id="pay-amount" name="amount" inputMode="decimal" required defaultValue={row.plan.payNow > 0 ? String(row.plan.payNow) : String(row.plan.remaining)} /></div>
            <div><Label htmlFor="pay-date">Reçu le</Label><Input id="pay-date" name="paid_on" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} /></div>
          </div>
          <div><Label htmlFor="pay-method">Moyen de paiement</Label><select id="pay-method" name="method" className="native-select w-full" defaultValue="Virement">{METHODS.map((m) => <option key={m}>{m}</option>)}</select></div>
          <div><Label htmlFor="pay-note">Note (facultatif)</Label><Input id="pay-note" name="note" maxLength={300} /></div>
          {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Fermer</Button><Button disabled={busy}><Send />Enregistrer le paiement</Button></div>
        </form>
      </div>
    </div>
  );
}

function PaymentRules({ companyId, initial, onSaved }: { companyId: string; initial: Board["settings"]; onSaved: () => Promise<unknown> }) {
  const save = useServerFn(savePaymentSettings);
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMsg("");
    const f = new FormData(e.currentTarget), n = (k: string) => Number(f.get(k));
    try {
      await save({ data: { companyId, values: { deposit_percent: n("deposit_percent"), deposit_due_days: n("deposit_due_days"), balance_days_before: n("balance_days_before"), grace_days: n("grace_days"), auto_reminders: f.get("auto_reminders") === "on", auto_cancel: f.get("auto_cancel") === "on", payment_instructions: String(f.get("payment_instructions") ?? ""), payment_link: String(f.get("payment_link") ?? "").trim() } } });
      setMsg("Règles enregistrées. Elles s'appliquent au calcul des échéances de tous les séjours."); await onSaved();
    } catch (x) { setMsg(x instanceof Error ? x.message : "Règles non enregistrées"); } finally { setBusy(false); }
  }
  return (
    <Panel title="Règles de paiement" subtitle="Acompte, solde, relances et blocage de l'accès du voyageur" className="mt-6">
      <form onSubmit={submit} className="space-y-4 p-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <div><Label htmlFor="r-dep">Acompte (%)</Label><Input id="r-dep" name="deposit_percent" type="number" min={0} max={100} defaultValue={initial.deposit_percent} /></div>
          <div><Label htmlFor="r-depd">Acompte dû sous (jours)</Label><Input id="r-depd" name="deposit_due_days" type="number" min={0} max={30} defaultValue={initial.deposit_due_days} /></div>
          <div><Label htmlFor="r-bal">Solde dû (jours avant l'arrivée)</Label><Input id="r-bal" name="balance_days_before" type="number" min={0} max={90} defaultValue={initial.balance_days_before} /></div>
          <div><Label htmlFor="r-gr">Tolérance avant annulation (jours)</Label><Input id="r-gr" name="grace_days" type="number" min={0} max={30} defaultValue={initial.grace_days} /></div>
        </div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="auto_reminders" defaultChecked={initial.auto_reminders} className="mt-1" />Envoyer automatiquement les relances par e-mail (à partir de 3 jours avant l'échéance, puis tous les 4 jours, 4 fois maximum).</label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="auto_cancel" defaultChecked={initial.auto_cancel} className="mt-1" /><span>Libérer automatiquement les dates d'un séjour resté impayé après la tolérance. <span className="text-muted-foreground">Désactivé par défaut : vous restez libre de patienter.</span></span></label>
        <div><Label htmlFor="r-ins">Comment vous payer (affiché au voyageur)</Label><Textarea id="r-ins" name="payment_instructions" rows={3} maxLength={2000} defaultValue={initial.payment_instructions} placeholder="Virement : IBAN … · Titulaire … · Indiquez votre référence de réservation en libellé." /></div>
        <div><Label htmlFor="r-link">Lien de paiement en ligne (facultatif)</Label><Input id="r-link" name="payment_link" type="url" defaultValue={initial.payment_link} placeholder="https://…" /><p className="mt-1 text-xs text-muted-foreground">Par exemple un lien de paiement Stripe, SumUp ou PayPal. Le paiement reçu est à enregistrer ici ensuite (bouton « Paiement »).</p></div>
        {msg && <p role="status" className="text-sm">{msg}</p>}
        <Button disabled={busy}>Enregistrer les règles</Button>
      </form>
    </Panel>
  );
}

/** Réservation en ligne : lien à mettre sur le site de l'établissement, ou page à intégrer. */
function OnlineBooking({ companyId }: { companyId: string }) {
  const get = useServerFn(getOnlineSettings), save = useServerFn(saveOnlineSettings), qc = useQueryClient();
  const q = useQuery({ queryKey: ["hotel-online", companyId], queryFn: () => get({ data: { companyId } }), retry: false });
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  if (!q.data) return null;
  const origin = typeof window === "undefined" ? "" : window.location.origin, url = `${origin}/reserver?e=${q.data.slug}`;
  const embed = `<iframe src="${url}" title="Réserver" style="width:100%;min-height:900px;border:0" loading="lazy"></iframe>`;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMsg(""); const f = new FormData(e.currentTarget);
    try { await save({ data: { companyId, enabled: f.get("enabled") === "on", welcome_message: String(f.get("welcome") ?? "") } }); await qc.invalidateQueries({ queryKey: ["hotel-online", companyId] }); setMsg("Réservation en ligne enregistrée."); }
    catch (x) { setMsg(x instanceof Error ? x.message : "Enregistrement impossible"); } finally { setBusy(false); }
  }
  const copy = (t: string) => void navigator.clipboard.writeText(t).then(() => setMsg("Copié."));
  return (
    <Panel title="Réservation en ligne (pour le site de l'établissement)" subtitle="Vos voyageurs choisissent dates et hébergement, voient le prix exact et envoient une demande" className="mt-6">
      <form onSubmit={submit} className="space-y-4 p-4">
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={q.data.enabled} className="mt-1" />Ouvrir la réservation en ligne. La demande bloque les dates (statut « Option ») et se confirme à réception de l'acompte. Une demande restée impayée après la tolérance libère ses dates automatiquement.</label>
        <div><Label htmlFor="o-welcome">Message d'accueil (facultatif)</Label><Textarea id="o-welcome" name="welcome" rows={2} maxLength={1000} defaultValue={q.data.welcome_message} /></div>
        <div className="space-y-2 text-sm">
          <div className="flex flex-wrap items-center gap-2"><input readOnly aria-label="Lien de réservation" value={url} className="min-w-0 flex-1 rounded border bg-background p-2 text-xs" onFocus={(e) => e.currentTarget.select()} /><Button type="button" size="sm" variant="outline" onClick={() => copy(url)}><Copy />Copier le lien</Button></div>
          <div className="flex flex-wrap items-center gap-2"><input readOnly aria-label="Code à intégrer" value={embed} className="min-w-0 flex-1 rounded border bg-background p-2 text-xs" onFocus={(e) => e.currentTarget.select()} /><Button type="button" size="sm" variant="outline" onClick={() => copy(embed)}><Copy />Copier le code à intégrer</Button></div>
        </div>
        {msg && <p role="status" className="text-sm">{msg}</p>}
        <Button disabled={busy}>Enregistrer</Button>
      </form>
    </Panel>
  );
}
