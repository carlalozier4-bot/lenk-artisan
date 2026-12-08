import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Mic, Plus, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dictateQuote, getVoiceStatus, submitVoiceQuote } from "@/lib/voice.functions";
import { VOICE_NOTICE, cleanQuoteDraft, draftTotal, quoteDraftIssues, quoteDraftWarnings, remainingFree, type QuoteDraft } from "@/lib/voice";
import { BuyVoiceCommands } from "./BuyVoiceCommands";
import { blobToBase64, useVoiceRecorder } from "./useVoiceRecorder";

type Step = "idle" | "working" | "review" | "sent";
type Opt = { id: string; name: string };
const eur = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const emptyDraft = (): QuoteDraft => ({ clientId: null, projectId: null, name: "", notes: "", lines: [] });
const num = (v: string) => (v.trim() === "" ? 0 : Number(v.replace(",", ".")) || 0);

/** Commande vocale « devis » : dicter, relire (client, lignes, prix), envoyer. Le devis arrive en notification « à valider » ; il ne devient un brouillon de devis qu'une fois validé. */
export function VoiceQuote({ companyId, ownerMode }: { companyId?: string; ownerMode?: boolean }) {
  const qc = useQueryClient();
  const statusFn = useServerFn(getVoiceStatus), dictateFn = useServerFn(dictateQuote), submitFn = useServerFn(submitVoiceQuote);
  const scope = companyId ? { companyId } : {};
  const status = useQuery({ queryKey: ["voice-status", companyId ?? "me", "quote"], queryFn: () => statusFn({ data: { ...scope, command: "quote" } }), retry: false });
  const [step, setStep] = useState<Step>("idle"), [message, setMessage] = useState(""), [transcript, setTranscript] = useState(""), [draft, setDraft] = useState<QuoteDraft>(emptyDraft()), [uncertain, setUncertain] = useState<string[]>([]), [confirmed, setConfirmed] = useState(false), [awaiting, setAwaiting] = useState("");
  const [clients, setClients] = useState<Opt[]>([]), [projects, setProjects] = useState<Opt[]>([]);
  const dictate = useMutation({
    mutationFn: async (audio: Blob) => dictateFn({ data: { ...scope, audio: await blobToBase64(audio), mime: (audio.type.split(";")[0] ?? "audio/webm") as "audio/webm" } }),
    onSuccess: (r) => { setTranscript(r.transcript); setDraft(r.draft); setUncertain(r.uncertain); setClients(r.clients); setProjects(r.projects); setConfirmed(false); setStep("review"); setMessage(""); void qc.invalidateQueries({ queryKey: ["voice-status"] }); },
    onError: (e) => { setStep("idle"); setMessage(e instanceof Error ? e.message : "Dictée impossible."); },
  });
  const rec = useVoiceRecorder((audio) => { setStep("working"); dictate.mutate(audio); });
  const send = useMutation({
    mutationFn: () => submitFn({ data: { ...scope, transcript, reviewed: true as const, quote: cleanQuoteDraft(draft) } }),
    onSuccess: (r) => { setAwaiting(r.awaiting); setStep("sent"); void qc.invalidateQueries({ queryKey: ["pending-quotes"] }); void qc.invalidateQueries({ queryKey: ["pending-count"] }); void qc.invalidateQueries({ queryKey: ["my-quote-proposals"] }); },
    onError: (e) => setMessage(e instanceof Error ? e.message : "Envoi impossible."),
  });
  const st = status.data?.quote, left = st ? remainingFree(st) : null;
  const clean = cleanQuoteDraft(draft), issues = quoteDraftIssues(clean), warnings = quoteDraftWarnings(clean);
  const setLine = (i: number, patch: Partial<QuoteDraft["lines"][number]>) => setDraft((d) => ({ ...d, lines: d.lines.map((l, k) => (k === i ? { ...l, ...patch } : l)) }));
  function reset() { setStep("idle"); setDraft(emptyDraft()); setTranscript(""); setUncertain([]); setConfirmed(false); setMessage(""); }

  return (
    <section className="space-y-3 rounded-lg border bg-card p-4" aria-label="Commande vocale : devis">
      <div className="flex items-baseline justify-between gap-2"><h2 className="font-semibold">Devis par la voix</h2>{left !== null && <span className="text-xs text-muted-foreground">{left} commande{left > 1 ? "s" : ""} restante{left > 1 ? "s" : ""} ce mois-ci</span>}</div>
      <BuyVoiceCommands {...(companyId ? { companyId } : {})} />

      {step === "idle" && <>
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">{VOICE_NOTICE.map((n) => <li key={n}>{n}</li>)}</ul>
        <p className="text-xs text-muted-foreground">Dites par exemple : « Devis pour Madame Martin, rénovation de salle de bain : dépose de l’ancienne baignoire, un forfait de 350 euros ; carrelage mural 12 mètres carrés à 45 euros du mètre ; fourniture et pose d’un meuble vasque, 680 euros. » Les prix sont ceux que vous dites, en hors taxes.</p>
        {rec.recording
          ? <Button variant="destructive" onClick={rec.stop}><Square />Terminer la dictée ({rec.seconds} s)</Button>
          : <Button onClick={() => void rec.start()} disabled={left === 0}><Mic />Dicter un devis</Button>}
        {left === 0 && <p role="alert" className="text-sm text-destructive">Plus de commande vocale « devis » disponible ce mois-ci.</p>}
      </>}
      {step === "working" && <p role="status" className="text-sm">Transcription et lecture du devis en cours… Votre enregistrement est supprimé dès que c’est terminé.</p>}

      {step === "review" && (
        <div className="space-y-3">
          <p className="text-sm font-medium">Relisez et corrigez : rien n’est encore enregistré.</p>
          <details className="rounded-md bg-muted/50 p-2 text-sm"><summary className="cursor-pointer">Ce qui a été compris (texte dicté)</summary><p className="mt-2 whitespace-pre-wrap">{transcript}</p></details>
          {uncertain.length > 0 && <p role="status" className="text-sm text-amber-800">À vérifier en priorité : {uncertain.join(" ; ")}.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><Label htmlFor="vq-name">Intitulé du devis</Label><Input id="vq-name" value={draft.name} maxLength={200} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>
            <div><Label htmlFor="vq-client">Client</Label><select id="vq-client" className="native-select w-full" value={draft.clientId ?? ""} onChange={(e) => setDraft({ ...draft, clientId: e.target.value || null })}><option value="">Choisir…</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div><Label htmlFor="vq-project">Chantier (facultatif)</Label><select id="vq-project" className="native-select w-full" value={draft.projectId ?? ""} onChange={(e) => setDraft({ ...draft, projectId: e.target.value || null })}><option value="">—</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          </div>
          {clients.length === 0 && <p className="text-xs text-muted-foreground">Aucun client dans le fichier : créez d’abord le client (à la main ou par la voix), puis revenez dicter le devis.</p>}
          <div className="space-y-2">
            {draft.lines.map((l, i) => (
              <div key={i} className="grid grid-cols-12 items-end gap-2">
                <div className="col-span-12 sm:col-span-5"><Input aria-label={`Désignation ligne ${i + 1}`} placeholder="Désignation" value={l.name} maxLength={200} onChange={(e) => setLine(i, { name: e.target.value })} /></div>
                <div className="col-span-3 sm:col-span-2"><Input aria-label={`Quantité ligne ${i + 1}`} inputMode="decimal" value={l.quantity === 0 ? "" : String(l.quantity)} placeholder="Qté" onChange={(e) => setLine(i, { quantity: num(e.target.value) })} /></div>
                <div className="col-span-3 sm:col-span-2"><Input aria-label={`Unité ligne ${i + 1}`} value={l.unit} maxLength={12} onChange={(e) => setLine(i, { unit: e.target.value })} /></div>
                <div className="col-span-4 sm:col-span-2"><Input aria-label={`Prix unitaire HT ligne ${i + 1}`} inputMode="decimal" placeholder="€ HT" value={l.unitPrice === 0 ? "" : String(l.unitPrice)} onChange={(e) => setLine(i, { unitPrice: num(e.target.value) })} /></div>
                <div className="col-span-2 sm:col-span-1"><Button type="button" size="icon" variant="ghost" aria-label={`Retirer la ligne ${i + 1}`} onClick={() => setDraft((d) => ({ ...d, lines: d.lines.filter((_, k) => k !== i) }))}><Trash2 /></Button></div>
              </div>
            ))}
            <Button type="button" size="sm" variant="outline" onClick={() => setDraft((d) => (d.lines.length < 30 ? { ...d, lines: [...d.lines, { name: "", unit: "u", quantity: 1, unitPrice: 0 }] } : d))}><Plus />Ajouter une ligne</Button>
            <p className="text-sm">Total HT : <strong>{eur(draftTotal(clean))}</strong></p>
          </div>
          <div><Label htmlFor="vq-notes">Remarque</Label><Input id="vq-notes" value={draft.notes} maxLength={1000} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></div>
          {issues.length > 0 && <ul role="status" className="space-y-1 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm dark:bg-amber-950/20">{issues.map((i) => <li key={i}>{i}</li>)}</ul>}
          {warnings.length > 0 && <ul role="status" className="space-y-1 text-xs text-muted-foreground">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>J’ai relu ce devis (client, quantités, prix) et je confirme son envoi pour validation. Le texte dicté sera conservé avec la demande ; l’enregistrement audio a été supprimé.</span></label>
          <div className="flex flex-wrap gap-2"><Button disabled={!confirmed || issues.length > 0 || send.isPending} onClick={() => send.mutate()}>{send.isPending ? "Envoi…" : "Envoyer pour validation"}</Button><Button variant="outline" onClick={reset} disabled={send.isPending}>Recommencer</Button></div>
        </div>
      )}

      {step === "sent" && (
        <div className="space-y-2" role="status">
          <p className="text-sm">{ownerMode ? "Devis en attente : il apparaît dans les notifications « à valider » en haut de la page. Quand vous l’aurez validé, un brouillon de devis sera créé dans vos devis, à compléter avant envoi au client." : awaiting === "responsable" ? "Devis envoyé : votre responsable doit le valider, puis la direction." : "Devis envoyé : la direction doit le valider."}</p>
          <Button variant="outline" onClick={reset}>Dicter un autre devis</Button>
        </div>
      )}
      {(rec.error || message) && <p role="alert" className="text-sm text-destructive">{rec.error || message}</p>}
    </section>
  );
}
