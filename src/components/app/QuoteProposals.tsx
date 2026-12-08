import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ValidationActions } from "./ValidationActions";
import { Label } from "@/components/ui/label";
import { decideQuoteProposal, getQuoteFormData, listMyQuoteProposals, listPendingQuoteProposals, proposeQuote } from "@/lib/quote-proposals.functions";

const STATUS = { pending_manager: "En attente de votre responsable", pending_final: "Validé par votre responsable : en attente de la direction", approved: "Validé", rejected: "Refusé" } as const;
const eur = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

/** Devis simplifiés à valider. Dirigeant : companyId fourni. Valideur désigné : sans companyId. */
export function PendingQuotes({ companyId }: { companyId?: string }) {
  const listFn = useServerFn(listPendingQuoteProposals), decideFn = useServerFn(decideQuoteProposal), qc = useQueryClient();
  const key = ["pending-quotes", companyId ?? "validator"];
  const list = useQuery({ queryKey: key, queryFn: () => listFn({ data: companyId ? { companyId } : {} }), refetchInterval: 30_000, retry: false });
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false);

  async function decide(id: string, approve: boolean, note: string) {
    setBusy(true); setMessage("");
    try {
      const r = await decideFn({ data: { ...(companyId ? { companyId } : {}), id, approve, note } });
      setMessage(!approve ? "Devis refusé." : r.outcome === "forward" ? "Validation enregistrée : transmise à la direction." : "Validé : un brouillon de devis a été créé dans vos devis, à compléter avant envoi.");
      await qc.invalidateQueries({ queryKey: key }); await qc.invalidateQueries({ queryKey: ["business"] });
    } catch (err) { setMessage(err instanceof Error ? err.message : "Action impossible"); }
    finally { setBusy(false); }
  }
  const rows = list.data ?? [];
  if (list.isError || (list.isSuccess && rows.length === 0 && !message)) return null;
  return (
    <section className="mb-6 space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-foreground dark:bg-amber-950/20">
      <h2 className="font-semibold">Devis simplifiés à valider ({rows.length}){companyId && rows.some((q) => q.status === "pending_final" && q.firstBy) ? <span className="ml-2 rounded-full bg-green-600 px-2 py-0.5 text-xs font-normal text-white">{rows.filter((q) => q.status === "pending_final" && q.firstBy).length} validé(s) par un responsable</span> : null}</h2>
      {message && <p role="status">{message}</p>}
      <ul className="divide-y">
        {rows.map((q) => (
          <li key={q.id} className="space-y-1 py-3">
            <p><strong>{q.name}</strong> · {q.client} <span className="text-muted-foreground">· proposé par {q.by || "un salarié"}</span></p>
            <ul className="text-xs text-muted-foreground">{q.lines.map((l, i) => <li key={i}>{l.name} — {l.quantity} {l.unit} × {eur(l.unitPrice)}</li>)}</ul>
            <p className="font-medium">Total HT : {eur(q.totalHt)}</p>
            {q.source === "voice" && <p className="text-xs text-muted-foreground"><span className="mr-1 rounded bg-info-soft px-1.5 py-0.5 text-info">Devis dicté à la voix</span>{q.transcript ? `« ${q.transcript} »` : ""}</p>}
            {q.notes && <p className="text-xs">{q.notes}</p>}
            <ValidationActions item={q} isOwner={Boolean(companyId)} busy={busy} onDecide={decide} />
          </li>
        ))}
      </ul>
    </section>
  );
}

type Line = { name: string; unit: string; quantity: string; unitPrice: string };
const emptyLine = (): Line => ({ name: "", unit: "u", quantity: "1", unitPrice: "" });

/** Espace salarié : créer un devis simplifié et suivre son état. */
export function ProposeQuote() {
  const formFn = useServerFn(getQuoteFormData), proposeFn = useServerFn(proposeQuote), listFn = useServerFn(listMyQuoteProposals), qc = useQueryClient();
  const form = useQuery({ queryKey: ["quote-form"], queryFn: () => formFn(), retry: false });
  const mine = useQuery({ queryKey: ["my-quote-proposals"], queryFn: () => listFn(), retry: false });
  const [lines, setLines] = useState<Line[]>([emptyLine()]), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const total = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0), 0);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMessage("");
    const el = e.currentTarget, f = new FormData(el);
    try {
      await proposeFn({ data: { clientId: String(f.get("client")), projectId: String(f.get("project") || "") || null, name: String(f.get("name")), notes: String(f.get("notes") ?? ""), lines: lines.map((l) => ({ name: l.name, unit: l.unit || "u", quantity: Number(l.quantity), unitPrice: Number(l.unitPrice) })) } });
      el.reset(); setLines([emptyLine()]); setMessage("Devis envoyé : votre responsable doit le valider."); await qc.invalidateQueries({ queryKey: ["my-quote-proposals"] });
    } catch (err) { setMessage(err instanceof Error ? err.message : "Envoi impossible"); }
    finally { setBusy(false); }
  }
  if (!form.data) return null;
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <h2 className="font-semibold">Créer un devis simplifié</h2>
      <form onSubmit={submit} className="space-y-3">
        <div><Label htmlFor="q-name">Intitulé</Label><Input id="q-name" name="name" required maxLength={200} placeholder="Ex. Remplacement chauffe-eau" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label htmlFor="q-client">Client</Label><select id="q-client" name="client" required className="native-select w-full" defaultValue=""><option value="" disabled>Choisir…</option>{form.data.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div><Label htmlFor="q-project">Chantier (facultatif)</Label><select id="q-project" name="project" className="native-select w-full" defaultValue=""><option value="">—</option>{form.data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        </div>
        {form.data.clients.length === 0 && <p className="text-xs text-muted-foreground">Aucun client validé pour l’instant : proposez-en un ci-dessus, puis revenez ici une fois validé.</p>}
        <div className="space-y-2">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-12 items-end gap-2">
              <div className="col-span-12 sm:col-span-5"><Label className="sr-only" htmlFor={`l-n-${i}`}>Désignation</Label><Input id={`l-n-${i}`} placeholder="Désignation" required value={l.name} onChange={(e) => setLine(i, { name: e.target.value })} maxLength={200} /></div>
              <div className="col-span-3 sm:col-span-2"><Input aria-label="Quantité" type="number" inputMode="decimal" min="0.01" step="0.01" required value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} /></div>
              <div className="col-span-3 sm:col-span-2"><Input aria-label="Unité" value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value })} maxLength={12} /></div>
              <div className="col-span-4 sm:col-span-2"><Input aria-label="Prix unitaire HT" type="number" inputMode="decimal" min="0" step="0.01" required placeholder="€ HT" value={l.unitPrice} onChange={(e) => setLine(i, { unitPrice: e.target.value })} /></div>
              <div className="col-span-2 sm:col-span-1">{lines.length > 1 && <Button type="button" size="icon" variant="ghost" aria-label="Retirer la ligne" onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))}><Trash2 /></Button>}</div>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => setLines((ls) => (ls.length < 30 ? [...ls, emptyLine()] : ls))}><Plus />Ajouter une ligne</Button>
          <p className="text-sm">Total HT : <strong>{eur(total)}</strong></p>
        </div>
        <div><Label htmlFor="q-notes">Remarque</Label><Input id="q-notes" name="notes" maxLength={1000} /></div>
        <Button className="w-full" disabled={busy || form.data.clients.length === 0}>Envoyer pour validation</Button>
      </form>
      {message && <p role="status" className="text-sm">{message}</p>}
      {(mine.data ?? []).length > 0 && (
        <ul className="divide-y text-sm">
          {mine.data?.map((q) => (
            <li key={q.id} className="py-2"><strong>{q.name}</strong> · {q.client} · {eur(q.totalHt)} · {STATUS[q.status as keyof typeof STATUS] ?? q.status}{q.status === "rejected" && q.decisionNote ? <span className="block text-xs text-muted-foreground">Motif : {q.decisionNote}</span> : null}</li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">Le devis n’est jamais envoyé au client : votre responsable le complète et l’envoie après validation.</p>
    </section>
  );
}
