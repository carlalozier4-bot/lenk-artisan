import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { decideReport, listReportsToReview } from "@/lib/reports.functions";
import { AUTHOR_LABEL, REPORT_MAX, REPORT_STATUS_LABEL, type ReportView } from "@/lib/reports";

const frDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

function Pending({ r, companyId, onDone }: { r: ReportView; companyId?: string; onDone: () => void }) {
  const decideFn = useServerFn(decideReport);
  const [text, setText] = useState(r.text), [refusing, setRefusing] = useState(false), [note, setNote] = useState(""), [error, setError] = useState("");
  const act = useMutation({
    mutationFn: (approve: boolean) => decideFn({ data: { ...(companyId ? { companyId } : {}), id: r.id, approve, ...(approve ? { text } : {}), note } }),
    onSuccess: onDone, onError: (e) => setError(e instanceof Error ? e.message : "Action impossible."),
  });
  return (
    <li className="space-y-2 py-4">
      <p className="text-sm"><strong>{r.projectName}</strong> · {frDay(r.date)} <span className="text-muted-foreground">· {r.authorName} ({AUTHOR_LABEL[r.authorKind]})</span></p>
      <label className="block text-xs text-muted-foreground" htmlFor={`rr-${r.id}`}>Texte (vous pouvez le corriger avant de le publier au client)</label>
      <textarea id={`rr-${r.id}`} className="min-h-28 w-full rounded-md border bg-background p-2 text-sm" maxLength={REPORT_MAX} value={text} onChange={(e) => setText(e.target.value)} />
      {text.trim() !== r.text.trim() && <p className="text-xs text-amber-800">Texte modifié : l’original de l’auteur est conservé.</p>}
      {refusing
        ? <div className="flex flex-wrap items-end gap-2"><div className="min-w-48 flex-1"><label htmlFor={`rn-${r.id}`} className="text-xs text-muted-foreground">Motif du refus (visible par l’auteur)</label><Input id={`rn-${r.id}`} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></div><Button variant="destructive" size="sm" disabled={act.isPending || note.trim().length < 3} onClick={() => act.mutate(false)}>Confirmer le refus</Button><Button variant="ghost" size="sm" onClick={() => setRefusing(false)}>Annuler</Button></div>
        : <div className="flex flex-wrap gap-2"><Button size="sm" disabled={act.isPending || text.trim().length < 10} onClick={() => act.mutate(true)}>{act.isPending ? "…" : "Publier au client"}</Button><Button size="sm" variant="outline" disabled={act.isPending} onClick={() => setRefusing(true)}>Refuser</Button></div>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </li>
  );
}

/** Comptes rendus des salariés, extras et sous-traitants : à relire, corriger, puis publier au client VIP. */
export function ReportsReview({ companyId }: { companyId?: string }) {
  const qc = useQueryClient(), listFn = useServerFn(listReportsToReview);
  const list = useQuery({ queryKey: ["reports-review", companyId ?? "me"], queryFn: () => listFn({ data: companyId ? { companyId } : {} }), refetchInterval: 30_000, retry: false });
  const done = () => { void qc.invalidateQueries({ queryKey: ["reports-review"] }); void qc.invalidateQueries({ queryKey: ["pending-count"] }); void qc.invalidateQueries({ queryKey: ["my-reports"] }); };
  if (list.isPending) return <p role="status" className="text-sm">Chargement des comptes rendus…</p>;
  if (list.isError) return <p role="alert" className="text-sm text-destructive">{list.error instanceof Error ? list.error.message : "Comptes rendus indisponibles."}</p>;
  const { pending, history } = list.data;
  return (
    <div className="space-y-5">
      <section className="rounded-lg border bg-card p-4">
        <h2 className="font-semibold">Comptes rendus à valider ({pending.length})</h2>
        {pending.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Aucun compte rendu en attente.</p> : <ul className="divide-y">{pending.map((r) => <Pending key={r.id} r={r} {...(companyId ? { companyId } : {})} onDone={done} />)}</ul>}
      </section>
      {history.length > 0 && (
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-2 font-semibold">Historique récent</h2>
          <ul className="divide-y text-sm">{history.map((r) => (
            <li key={r.id} className="py-3"><p><strong>{r.projectName}</strong> · {frDay(r.date)} <span className="text-muted-foreground">· {r.authorName} · {REPORT_STATUS_LABEL[r.status]}{r.decidedByName ? ` par ${r.decidedByName}` : ""}</span></p>
              <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{r.text}</p>{r.status === "rejected" && r.decisionNote && <p className="text-xs">Motif : {r.decisionNote}</p>}{r.edited && <p className="text-xs text-amber-800">Corrigé avant publication.</p>}</li>
          ))}</ul>
        </section>
      )}
    </div>
  );
}
