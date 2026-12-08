import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dictateClient, getVoiceStatus, submitVoiceClient } from "@/lib/voice.functions";
import { VOICE_NOTICE, clientDraftIssues, cleanClientDraft, emptyClientDraft, remainingFree, type ClientDraft } from "@/lib/voice";
import { BuyVoiceCommands } from "./BuyVoiceCommands";
import { blobToBase64, useVoiceRecorder } from "./useVoiceRecorder";

type Step = "idle" | "working" | "review" | "sent";
const FIELD_LABEL: Record<string, string> = { name: "Nom", firstName: "Prénom", phone: "Téléphone", email: "E-mail", address: "Adresse", city: "Ville", siret: "SIRET", notes: "Remarque", clientType: "Type" };

/** Commande vocale « nouveau client » : dicter, relire, envoyer. Le client arrive en notification « à valider » avant d'entrer dans le fichier. */
export function VoiceClient({ companyId, ownerMode }: { companyId?: string; ownerMode?: boolean }) {
  const qc = useQueryClient();
  const statusFn = useServerFn(getVoiceStatus), dictateFn = useServerFn(dictateClient), submitFn = useServerFn(submitVoiceClient);
  const scope = companyId ? { companyId } : {};
  const status = useQuery({ queryKey: ["voice-status", companyId ?? "me", "client"], queryFn: () => statusFn({ data: { ...scope, command: "client" } }), retry: false });
  const [step, setStep] = useState<Step>("idle"), [message, setMessage] = useState(""), [transcript, setTranscript] = useState(""), [draft, setDraft] = useState<ClientDraft>(emptyClientDraft()), [uncertain, setUncertain] = useState<string[]>([]), [confirmed, setConfirmed] = useState(false), [awaiting, setAwaiting] = useState("");
  const dictate = useMutation({
    mutationFn: async (audio: Blob) => dictateFn({ data: { ...scope, audio: await blobToBase64(audio), mime: (audio.type.split(";")[0] ?? "audio/webm") as "audio/webm" } }),
    onSuccess: (r) => { setTranscript(r.transcript); setDraft(r.draft); setUncertain(r.uncertain); setConfirmed(false); setStep("review"); setMessage(""); void qc.invalidateQueries({ queryKey: ["voice-status"] }); },
    onError: (e) => { setStep("idle"); setMessage(e instanceof Error ? e.message : "Dictée impossible."); },
  });
  const rec = useVoiceRecorder((audio) => { setStep("working"); dictate.mutate(audio); });
  const send = useMutation({
    mutationFn: () => submitFn({ data: { ...scope, transcript, reviewed: true as const, client: cleanClientDraft(draft) } }),
    onSuccess: (r) => { setAwaiting(r.awaiting); setStep("sent"); void qc.invalidateQueries({ queryKey: ["pending-clients"] }); void qc.invalidateQueries({ queryKey: ["pending-count"] }); void qc.invalidateQueries({ queryKey: ["my-proposals"] }); },
    onError: (e) => setMessage(e instanceof Error ? e.message : "Envoi impossible."),
  });
  const st = status.data?.client, left = st ? remainingFree(st) : null;
  const set = (k: keyof ClientDraft, v: string) => setDraft((d) => ({ ...d, [k]: v }));
  const issues = clientDraftIssues(cleanClientDraft(draft));
  const flag = (k: string) => (uncertain.some((u) => u.toLowerCase().includes((FIELD_LABEL[k] ?? k).toLowerCase())) ? "border-amber-500 ring-1 ring-amber-400" : "");
  const input = (k: Exclude<keyof ClientDraft, "clientType">, type = "text", span = false) => (
    <div className={span ? "col-span-2" : ""}><Label htmlFor={`vc-${k}`}>{FIELD_LABEL[k]}</Label><Input id={`vc-${k}`} type={type} className={flag(k)} value={draft[k]} maxLength={k === "notes" ? 1000 : 300} onChange={(e) => set(k, e.target.value)} /></div>
  );
  function reset() { setStep("idle"); setDraft(emptyClientDraft()); setTranscript(""); setUncertain([]); setConfirmed(false); setMessage(""); }

  return (
    <section className="space-y-3 rounded-lg border bg-card p-4" aria-label="Commande vocale : nouveau client">
      <div className="flex items-baseline justify-between gap-2"><h2 className="font-semibold">Nouveau client par la voix</h2>{left !== null && <span className="text-xs text-muted-foreground">{left} commande{left > 1 ? "s" : ""} restante{left > 1 ? "s" : ""} ce mois-ci</span>}</div>
      <BuyVoiceCommands {...(companyId ? { companyId } : {})} />

      {step === "idle" && <>
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">{VOICE_NOTICE.map((n) => <li key={n}>{n}</li>)}</ul>
        <p className="text-xs text-muted-foreground">Dites par exemple : « Nouveau client, Madame Martin Sophie, particulier, téléphone 06 12 34 56 78, 12 rue des Lilas à Orléans, rénovation de salle de bain. »</p>
        {rec.recording
          ? <Button variant="destructive" onClick={rec.stop}><Square />Terminer la dictée ({rec.seconds} s)</Button>
          : <Button onClick={() => void rec.start()} disabled={left === 0}><Mic />Dicter un nouveau client</Button>}
        {left === 0 && <p role="alert" className="text-sm text-destructive">Plus de commande vocale « client » disponible ce mois-ci.</p>}
      </>}
      {step === "working" && <p role="status" className="text-sm">Transcription en cours… Votre enregistrement est supprimé dès que c’est terminé.</p>}

      {step === "review" && (
        <div className="space-y-3">
          <p className="text-sm font-medium">Relisez et corrigez : rien n’est encore enregistré.</p>
          <details className="rounded-md bg-muted/50 p-2 text-sm"><summary className="cursor-pointer">Ce qui a été compris (texte dicté)</summary><p className="mt-2 whitespace-pre-wrap">{transcript}</p></details>
          {uncertain.length > 0 && <p role="status" className="text-sm text-amber-800">À vérifier en priorité : {uncertain.join(", ")}.</p>}
          <div className="grid grid-cols-2 gap-3">
            {input("name")}{input("firstName")}
            <div><Label htmlFor="vc-type">Type</Label><select id="vc-type" className="native-select w-full" value={draft.clientType} onChange={(e) => set("clientType", e.target.value)}><option value="particulier">Particulier</option><option value="professionnel">Professionnel</option><option value="public">Public</option></select></div>
            {input("phone", "tel")}{input("email", "email", true)}{input("address", "text", true)}{input("city")}{input("siret")}{input("notes", "text", true)}
          </div>
          {issues.length > 0 && <ul role="status" className="space-y-1 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm dark:bg-amber-950/20">{issues.map((i) => <li key={i}>{i}</li>)}</ul>}
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>J’ai relu ces informations et je confirme leur envoi pour validation. Le texte dicté sera conservé avec la demande ; l’enregistrement audio a été supprimé.</span></label>
          <div className="flex flex-wrap gap-2"><Button disabled={!confirmed || !draft.name.trim() || send.isPending} onClick={() => send.mutate()}>{send.isPending ? "Envoi…" : "Envoyer pour validation"}</Button><Button variant="outline" onClick={reset} disabled={send.isPending}>Recommencer</Button></div>
        </div>
      )}

      {step === "sent" && (
        <div className="space-y-2" role="status">
          <p className="text-sm">{ownerMode ? "Client enregistré en attente : il apparaît dans les notifications « à valider » en haut de la page. Il entrera au fichier clients quand vous l’aurez validé." : awaiting === "responsable" ? "Demande envoyée : votre responsable doit la valider, puis la direction." : "Demande envoyée : la direction doit la valider."}</p>
          <Button variant="outline" onClick={reset}>Dicter un autre client</Button>
        </div>
      )}
      {(rec.error || message) && <p role="alert" className="text-sm text-destructive">{rec.error || message}</p>}
    </section>
  );
}
