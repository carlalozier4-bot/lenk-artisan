import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, ExternalLink, Landmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import { useHotelRefs } from "./HotelModule";
import { getTaxSetup, saveTaxFiling, saveTaxSettings, type Filing } from "@/lib/hotel-tax.functions";
import { PERIODICITIES, TAX_LABEL, remainingToPay, taxLines, taxState, type TaxLine, type TaxState } from "@/lib/hotel-tax";
import { useHotelSettings } from "./HotelViews";
import { eur, fdate } from "@/lib/fmt";
import type { Company } from "@/types/btp";
import type { BookingLite } from "@/lib/hotel-pricing";

const num = (v: unknown) => Number(v ?? 0) || 0;
const tone = (s: TaxState) => (s === "en_retard" ? "danger" : s === "a_declarer" || s === "declaree" ? "warning" : s === "reversee" ? "success" : "neutral") as "danger" | "warning" | "success" | "neutral";
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());

/** Taxe de séjour : montants par période, échéances, et suivi de la déclaration et du reversement à la commune. */
export function HotelTouristTax({ company }: { company: Company }) {
  const hs = useHotelSettings(company.id), refs = useHotelRefs(company.id, ["hotel_bookings"]);
  const get = useServerFn(getTaxSetup), saveF = useServerFn(saveTaxFiling), qc = useQueryClient();
  const q = useQuery({ queryKey: ["hotel-tax", company.id], queryFn: () => get({ data: { companyId: company.id } }), retry: false });
  const [year, setYear] = useState(new Date().getFullYear()), [open, setOpen] = useState<TaxLine | null>(null), [err, setErr] = useState("");
  const t = today(), s = hs.data, set = q.data?.settings;
  const bookings = (refs.data?.hotel_bookings ?? []).map((r) => ({ id: String(r.id), unit_id: String(r.unit_id), arrival: String(r.arrival), departure: String(r.departure), status: String(r.status), tourist_tax: num(r.tourist_tax), tourist_tax_collected_by_channel: r.tourist_tax_collected_by_channel === true, nights_amount: 0, total_ttc: 0, commission: 0, net_amount: 0 })) as unknown as (BookingLite & { tourist_tax_collected_by_channel: boolean })[];
  const filings = new Map<string, Filing>((q.data?.filings ?? []).map((f) => [f.period_start, f]));
  const lines = set ? taxLines(bookings, set.periodicity, year, set.deadline_days) : [];
  const all = set ? [...taxLines(bookings, set.periodicity, year - 1, set.deadline_days), ...lines, ...taxLines(bookings, set.periodicity, year + 1, set.deadline_days)] : [];
  const remaining = remainingToPay(all, filings, t);
  const late = lines.filter((l) => taxState(l, filings.get(l.start), t) === "en_retard");
  const next = lines.map((l) => ({ l, st: taxState(l, filings.get(l.start), t) })).filter((x) => x.st === "a_declarer" || x.st === "declaree").sort((a, b) => a.l.due.localeCompare(b.l.due))[0];
  async function file(l: TaxLine, ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault(); setErr(""); const f = new FormData(ev.currentTarget), status = String(f.get("status")) as Filing["status"];
    try {
      await saveF({ data: { companyId: company.id, period_start: l.start, period_end: l.end, amount: l.direct, status, declared_on: status === "À déclarer" ? null : String(f.get("declared_on") || t), paid_on: status === "Reversée" ? String(f.get("paid_on") || t) : null, reference: String(f.get("reference") ?? "") } });
      await qc.invalidateQueries({ queryKey: ["hotel-tax", company.id] }); setOpen(null);
    } catch (x) { setErr(x instanceof Error ? x.message : "Enregistrement impossible"); }
  }
  return (
    <>
      <PageHeader pole="Pilotage & Finances" title="Taxe de séjour" description="Ce que vous avez perçu pour la commune, ce qui reste à déclarer et à reverser, et les échéances. Cet argent n'est pas le vôtre : il est à mettre de côté."
        actions={<div className="flex items-center gap-1"><Button size="icon" variant="outline" aria-label="Année précédente" onClick={() => setYear(year - 1)}><ChevronLeft /></Button><span className="min-w-16 text-center text-sm font-medium">{year}</span><Button size="icon" variant="outline" aria-label="Année suivante" onClick={() => setYear(year + 1)}><ChevronRight /></Button></div>} />
      {s && <p className="mb-4 rounded-md bg-info-soft p-3 text-sm">Mode appliqué : {s.tourist_tax_mode === "par_personne" ? `tarif fixe de ${eur(num(s.tourist_tax_flat))} par adulte et par nuit` : `${(num(s.tourist_tax_rate) * 100).toLocaleString("fr-FR")} % du prix par personne et par nuit${s.tourist_tax_cap !== null ? `, plafonné à ${eur(num(s.tourist_tax_cap))}` : ""}`}{num(s.tourist_tax_additional_rate) > 0 ? ` + taxe additionnelle de ${Math.round(num(s.tourist_tax_additional_rate) * 100)} %` : ""} · mineurs exonérés. <Link to="/parametres" className="underline">Modifier</Link>. Les tarifs dépendent de la délibération de votre commune : vérifiez-les auprès d'elle.</p>}
      {set && (
        <KpiGrid>
          <Kpi label="À mettre de côté pour la commune" value={eur(remaining)} icon={Landmark} hint="Perçue par vous, pas encore reversée" tone={remaining > 0 ? "warning" : "success"} />
          <Kpi label="En retard" value={String(late.length)} tone={late.length ? "danger" : "success"} hint="Périodes dont l'échéance est dépassée" />
          <Kpi label="Prochaine échéance" value={next ? fdate(next.l.due) : "—"} hint={next ? next.l.label : "Rien à déclarer"} />
          <Kpi label="Collectée par les plateformes" value={eur(lines.reduce((a, l) => a + l.channel, 0))} hint={`Non reversée par vous · ${year}`} />
        </KpiGrid>
      )}
      <Panel title={`Périodes ${year}${set?.commune ? ` · ${set.commune}` : ""}`} subtitle={set ? `Déclaration ${set.periodicity}, échéance indicative ${set.deadline_days} jours après la fin de période` : ""}>
        {q.isPending && <p role="status" className="p-4">Chargement…</p>}
        {set && <DataTable<TaxLine> rows={lines.map((l) => ({ ...l }))} cols={[
          { key: "p", label: "Période", render: (l) => l.label },
          { key: "n", label: "Nuitées", align: "right", render: (l) => l.nights },
          { key: "d", label: "Perçue par vous", align: "right", render: (l) => <strong>{eur(l.direct)}</strong> },
          { key: "c", label: "Collectée plateformes", align: "right", render: (l) => eur(l.channel) },
          { key: "e", label: "Échéance", render: (l) => fdate(l.due) },
          { key: "s", label: "État", render: (l) => { const f = filings.get(l.start), st = taxState(l, f, t); return <><Status tone={tone(st)}>{TAX_LABEL[st]}</Status>{f?.status === "Reversée" && <div className="mt-1 text-xs text-muted-foreground">{f.paid_on ? `le ${fdate(f.paid_on)}` : ""}{f.reference ? ` · réf. ${f.reference}` : ""}</div>}{f && f.status === "Reversée" && Math.abs(f.amount - l.direct) > 0.01 && <div className="mt-1 text-xs text-warning">Montant reversé {eur(f.amount)} ≠ calculé {eur(l.direct)}</div>}</>; } },
          { key: "x", label: "", render: (l) => taxState(l, filings.get(l.start), t) === "rien" || taxState(l, filings.get(l.start), t) === "en_cours" ? null : <Button size="sm" variant="outline" onClick={() => setOpen(l)}>Suivre</Button> },
        ]} />}
      </Panel>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Suivi de la déclaration" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={(e) => void file(open, e)} className="w-full max-w-md space-y-3 rounded-lg border bg-background p-5 shadow-xl">
            <h2 className="text-lg font-semibold">{open.label}</h2>
            <p className="text-sm text-muted-foreground">Taxe perçue à reverser : <strong>{eur(open.direct)}</strong>. {set?.portal_url && <a className="underline" href={set.portal_url} target="_blank" rel="noopener noreferrer">Ouvrir le portail de la commune <ExternalLink className="inline h-3 w-3" /></a>}</p>
            <div><Label htmlFor="tx-st">Où en êtes-vous ?</Label><select id="tx-st" name="status" className="native-select w-full" defaultValue={filings.get(open.start)?.status ?? "À déclarer"}><option>À déclarer</option><option>Déclarée</option><option>Reversée</option></select></div>
            <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="tx-d">Déclarée le</Label><Input id="tx-d" type="date" name="declared_on" defaultValue={filings.get(open.start)?.declared_on ?? t} /></div><div><Label htmlFor="tx-p">Reversée le</Label><Input id="tx-p" type="date" name="paid_on" defaultValue={filings.get(open.start)?.paid_on ?? t} /></div></div>
            <div><Label htmlFor="tx-r">Référence (facultatif)</Label><Input id="tx-r" name="reference" maxLength={120} defaultValue={filings.get(open.start)?.reference ?? ""} /></div>
            {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setOpen(null)}>Fermer</Button><Button>Enregistrer</Button></div>
          </form>
        </div>
      )}
      {set && <Rules key={JSON.stringify(set)} companyId={company.id} initial={set} onSaved={() => qc.invalidateQueries({ queryKey: ["hotel-tax", company.id] })} />}
    </>
  );
}

function Rules({ companyId, initial, onSaved }: { companyId: string; initial: TaxInit; onSaved: () => Promise<unknown> }) {
  const save = useServerFn(saveTaxSettings), [msg, setMsg] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setMsg(""); const f = new FormData(e.currentTarget);
    try { await save({ data: { companyId, commune: String(f.get("commune") ?? ""), portal_url: String(f.get("portal") ?? "").trim(), periodicity: String(f.get("periodicity")) as (typeof PERIODICITIES)[number], deadline_days: Number(f.get("days")), reminders: f.get("reminders") === "on" } }); setMsg("Enregistré."); await onSaved(); } catch (x) { setMsg(x instanceof Error ? x.message : "Enregistrement impossible"); }
  }
  return (
    <Panel title="Mon reversement à la commune" subtitle="À régler d'après ce que votre commune vous a communiqué" className="mt-6">
      <form onSubmit={submit} className="space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="tx-commune">Commune ou intercommunalité</Label><Input id="tx-commune" name="commune" maxLength={200} defaultValue={initial.commune} /></div>
          <div><Label htmlFor="tx-portal">Portail de déclaration (https://…)</Label><Input id="tx-portal" name="portal" type="url" defaultValue={initial.portal_url} placeholder="https://" /></div>
          <div><Label htmlFor="tx-per">Rythme de déclaration</Label><select id="tx-per" name="periodicity" className="native-select w-full" defaultValue={initial.periodicity}>{PERIODICITIES.map((p) => <option key={p} value={p}>{p}</option>)}</select></div>
          <div><Label htmlFor="tx-days">Échéance : jours après la fin de période</Label><Input id="tx-days" name="days" type="number" min={0} max={120} defaultValue={initial.deadline_days} /></div>
        </div>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="reminders" defaultChecked={initial.reminders} className="mt-1" />Me prévenir par e-mail dans les 10 jours avant l'échéance, puis chaque semaine tant que ce n'est pas reversé.</label>
        {msg && <p role="status" className="text-sm">{msg}</p>}
        <Button>Enregistrer</Button>
      </form>
    </Panel>
  );
}
type TaxInit = Awaited<ReturnType<typeof getTaxSetup>>["settings"];
