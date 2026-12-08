import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { dictateInspection } from "@/lib/immo-edl.functions";
import { blobToBase64, useVoiceRecorder } from "./useVoiceRecorder";

type Mime = "audio/webm" | "audio/ogg" | "audio/mp4" | "audio/wav";
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Dictée impossible");

/** Dictée vocale du nouvel état des lieux : l'IA remplit le formulaire, l'agent relit puis enregistre. */
export function InspectionDictation({
  companyId,
  form,
}: {
  companyId: string;
  form: HTMLFormElement | null;
}) {
  const dictate = useServerFn(dictateInspection);
  const [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  const rec = useVoiceRecorder((audio) => {
    void (async () => {
      if (!form) return;
      setBusy(true);
      setMsg("");
      try {
        const r = await dictate({
          data: { companyId, audio: await blobToBase64(audio), mime: audio.type as Mime },
        });
        let n = 0;
        const set = (k: string, v: string) => {
          const el = form.elements.namedItem(k) as
            HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
          if (!el || !v) return;
          el.value = v;
          n++;
        };
        for (const [k, v] of Object.entries(r.fields)) set(k, v);
        const chk = (k: string, v: boolean | null) => {
          const el = form.elements.namedItem(k) as HTMLInputElement | null;
          if (el && v !== null) {
            el.checked = v;
            n++;
          }
        };
        chk("smoke_detector", r.smoke_detector);
        chk("conforming", r.conforming);
        setMsg(
          n
            ? `${n} champ${n > 1 ? "s" : ""} rempli${n > 1 ? "s" : ""} par l'IA. Relisez et corrigez, puis cliquez sur « Enregistrer » pour valider. Choisissez le bail, le type et la date si ce n'est pas fait.`
            : "Rien de reconnu : recommencez en citant les compteurs, les clés et l'état général.",
        );
      } catch (e) {
        setMsg(errMsg(e));
      } finally {
        setBusy(false);
      }
    })();
  });
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 p-3">
      {rec.recording ? (
        <Button type="button" variant="destructive" onClick={rec.stop}>
          Arrêter ({rec.seconds}s)
        </Button>
      ) : (
        <Button type="button" variant="outline" disabled={busy} onClick={() => void rec.start()}>
          {busy ? "Analyse en cours…" : "Dicter l'état des lieux"}
        </Button>
      )}
      <span className="text-xs text-muted-foreground">
        Parlez librement : compteurs, clés, chauffage, détecteur de fumée, état général. L'IA rédige
        les champs, vous validez.
      </span>
      {rec.error && <span className="text-xs text-destructive">{rec.error}</span>}
      {msg && (
        <span role="status" className="w-full text-sm">
          {msg}
        </span>
      )}
    </div>
  );
}
