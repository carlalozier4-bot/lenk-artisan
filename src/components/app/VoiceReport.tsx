import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dictateReport, listMyReports, submitReport } from "@/lib/reports.functions";
import { getVoiceStatus } from "@/lib/voice.functions";
import { VOICE_NOTICE, remainingFree } from "@/lib/voice";
import { REPORT_MAX, REPORT_STATUS_LABEL } from "@/lib/reports";
import { parisDay } from "@/lib/punch";
import { BuyVoiceCommands } from "./BuyVoiceCommands";
import { blobToBase64, useVoiceRecorder } from "./useVoiceRecorder";

type Step = "idle" | "working" | "review" | "sent";
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Compte rendu de journée dicté : écrit comme une note à relire, rattaché à un chantier, puis validé avant d'être visible par le client VIP. */
export function VoiceReport({ companyId, ownerMode, projects }: { companyId?: string; ownerMode?: boolean; projects: Array<{ id: string; name: string }> }) {
  const qc = useQueryClient();
  const statusFn = useServerFn(getVoiceStatus), dictateFn = useServerFn(dictateReport), submitFn = useServerFn(submitReport), mineFn = useServerFn(listMyReports);
  const scope = companyId ? { companyId } : {};
  const today = parisDay(new Date());
  const status = useQuery({ queryKey: ["voice-status", companyId ?? "me", "report"], queryFn: () => statusFn({ data: { ...scope, command: "report" } }), retry: false });
  const mine = useQuery({ queryKey: ["my-reports", companyId ?? "me"], queryFn: () => mineFn({ data: scope }), retry: false });
  const [step, setStep] = useState<Step>("idle"), [message, setMessage] = useState(""), [text, setText] = useState(""), [original, setOriginal] = useState(""), [source, setSource] = useState<"voice" | "manual">("voice");
  const [projectId, setProjectId] = useState(projects.length === 1 ? projects[0]!.id : ""), [date, setDate] = useState(today), [confirmed, setConfirmed] = useState(false), [outcome, setOutcome] = useState<{ published: boolean; awaiting: string } | null>(null);
  const dictate = useMutation({
    mutationFn: async (audio: Blob) => dictateFn({ data: { ...scope, audio: await blobToBase64(audio), mime: (audio.type.split(";")[0] ?? "audio/webm") as "audio/webm" } }),
    onSuccess: (r) => { setText(r.transcript); setOriginal(r.transcript); setSource("voice"); setConfirmed(false); setStep("review"); setMessage(""); void qc.invalidateQueries({ queryKey: ["voice-status"] }); },
    onError: (e) => { setStep("idle"); setMessage(e instanceof Error ? e.message : "Dictée impossible."); },
  });
  const rec = useVoiceRecorder((audio) => { setStep("working"); dictate.mutate(audio); });
  const send = useMutation({
    mutationFn: (publishNow: boolean) => submitFn({ data: { ...scope, projectId, reportDate: date, text, original: source === "voice" ? original : "", source, reviewed: true as const, publishNow } }),
    onSuccess: (r) => { setOutcome({ published: r.published, awaiting: r.awaiting }); setStep("sent"); void qc.invalidateQueries({ queryKey: ["my-reports"] }); void qc.invalidateQueries({ queryKey: ["reports-review"] }); void qc.invalidateQueries({ queryKey: ["pending-count"] }); },
    onError: (e) => setMessage(e instanceof Error ? e.message : "Envoi impossible."),
  });
  const st = status.data?.report, left = st ? remainingFree(st) : null;
  const ready = confirmed && Boolean(projectId) && text.trim().length >= 10 && !send.isPending;
  function reset() { setStep("idle"); setText(""); setOriginal(""); setConfirmed(false); setMessage(""); setDate(today); }

  return (
    <section className="space-y-3 rounded-lg border bg-card p-4" aria-label="Commande vocale : compte rendu de journée">
      <div className="flex items-baseline justify-between gap-2"><h2 className="font-semibold">Compte rendu de la journée</h2>{left !== null && <span className="text-xs text-muted-foreground">{left} dictée{left > 1 ? "s" : ""} restante{left > 1 ? "s" : ""} ce mois-ci</span>}</div>
      <BuyVoiceCommands {...(companyId ? { companyId } : {})} />

      {step === "idle" && <>
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">{VOICE_NOTICE.map((n) => <li key={n}>{n}</li>)}</ul>
        <p className="text-xs text-muted-foreground">Racontez la journée : travaux réalisés, avancement, difficultés, matériel manquant, suite prévue. Le texte sera relu par une personne habilitée avant que le client le voie.</p>
        <div className="flex flex-wrap gap-2">
          {rec.recording
            ? <Button variant="destructive" onClick={rec.stop}><Square />Terminer la dictée ({rec.seconds} s)</Button>
            : <Button onClick={() => void rec.start()} disabled={left === 0}><Mic />Dicter le compte rendu</Button>}
          {!rec.recording && <Button variant="outline" onClick={() => { setSource("manual"); setText(""); setOriginal(""); setConfirmed(false); setStep("review"); }}>Écrire à la main</Button>}
        </div>
        {left === 0 && <p role="alert" className="text-sm text-destructive">Plus de dictée « compte rendu » disponible ce mois-ci : vous pouvez l’écrire à la main.</p>}
      </>}
      {step === "working" && <p role="status" className="text-sm">Transcription en cours… Votre enregistrement est supprimé dès que c’est terminé.</p>}

      {step === "review" && (
        <div className="space-y-3">
          <p className="text-sm font-medium">Relisez et corrigez le texte : rien n’est encore envoyé.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label htmlFor="vr-project">Chantier</Label><select id="vr-project" className="native-select w-full" value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">Choisir un chantier</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
            <div><Label htmlFor="vr-date">Journée concernée</Label><Input id="vr-date" type="date" value={date} min={addDays(today, -7)} max={today} onChange={(e) => setDate(e.target.value)} /></div>
          </div>
          <div><Label htmlFor="vr-text">Compte rendu</Label><textarea id="vr-text" className="min-h-40 w-full rounded-md border bg-background p-2 text-sm" maxLength={REPORT_MAX} value={text} onChange={(e) => setText(e.target.value)} /></div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>J’ai relu ce texte : il est exact et ne contient pas d’information inutile sur des personnes. {ownerMode ? "Une fois publié, votre client le verra dans son espace." : "Il sera contrôlé avant d’être visible par le client."}</span></label>
          <div className="flex flex-wrap gap-2">
            {ownerMode
              ? <><Button disabled={!ready} onClick={() => send.mutate(true)}>{send.isPending ? "Envoi…" : "Publier dans l’espace client"}</Button><Button variant="outline" disabled={!ready} onClick={() => send.mutate(false)}>Enregistrer sans publier</Button></>
              : <Button disabled={!ready} onClick={() => send.mutate(false)}>{send.isPending ? "Envoi…" : "Envoyer pour validation"}</Button>}
            <Button variant="ghost" onClick={reset} disabled={send.isPending}>Annuler</Button>
          </div>
        </div>
      )}

      {step === "sent" && (
        <div className="space-y-2" role="status">
          <p className="text-sm">{outcome?.published ? "Compte rendu publié : le client le voit dans son espace VIP." : ownerMode ? "Compte rendu enregistré : à valider dans la liste ci-dessous avant publication." : outcome?.awaiting === "responsable" ? "Compte rendu envoyé : votre responsable doit le valider avant que le client le voie." : "Compte rendu envoyé : la direction doit le valider avant que le client le voie."}</p>
          <Button variant="outline" onClick={reset}>Un autre compte rendu</Button>
        </div>
      )}
      {(rec.error || message) && <p role="alert" className="text-sm text-destructive">{rec.error || message}</p>}

      {(mine.data ?? []).length > 0 && (
        <div className="border-t pt-3"><h3 className="mb-2 text-sm font-semibold">Mes derniers comptes rendus</h3>
          <ul className="divide-y text-sm">{mine.data!.slice(0, 8).map((r) => (
            <li key={r.id} className="py-2"><span className="font-medium">{new Date(`${r.date}T12:00:00`).toLocaleDateString("fr-FR")} · {r.projectName}</span> <span className="text-muted-foreground">— {REPORT_STATUS_LABEL[r.status]}{r.status === "rejected" && r.decisionNote ? ` : ${r.decisionNote}` : ""}</span></li>
          ))}</ul></div>
      )}
    </section>
  );
}
