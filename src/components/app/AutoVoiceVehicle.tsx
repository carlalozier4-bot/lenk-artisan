import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dictateVehicle } from "@/lib/auto-voice.functions";
import { getVoiceStatus } from "@/lib/voice.functions";
import { remainingFree } from "@/lib/voice";
import type { AutoRow } from "@/lib/auto";
import { blobToBase64, useVoiceRecorder } from "./useVoiceRecorder";

/**
 * Bouton « Dicter un véhicule » du livre de police : on parle, l'IA remplit la fiche, le formulaire s'ouvre pré-rempli.
 * Rien n'est enregistré sans relecture ; l'enregistrement audio n'est jamais conservé.
 */
export function AutoVoiceVehicle({
  companyId,
  onDraft,
}: {
  companyId: string;
  onDraft: (row: AutoRow, info: string) => void;
}) {
  const qc = useQueryClient();
  const dictate = useServerFn(dictateVehicle),
    statusFn = useServerFn(getVoiceStatus);
  const status = useQuery({
    queryKey: ["voice-status", companyId, "report"],
    queryFn: () => statusFn({ data: { companyId, command: "report" } }),
    retry: false,
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const rec = useVoiceRecorder(async (audio) => {
    setBusy(true);
    setError("");
    try {
      const r = await dictate({
        data: {
          companyId,
          audio: await blobToBase64(audio),
          mime: (audio.type.split(";")[0] ?? "audio/webm") as "audio/webm",
        },
      });
      void qc.invalidateQueries({ queryKey: ["voice-status"] });
      onDraft(
        { id: "", ...r.draft } as AutoRow,
        `Compris : « ${r.transcript} »${r.uncertain.length ? ` — à vérifier en priorité : ${r.uncertain.join(", ")}` : ""}`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Dictée impossible.");
    } finally {
      setBusy(false);
    }
  });
  const st = status.data?.report;
  const left = st ? remainingFree(st) : null;
  return (
    <div className="flex flex-col items-end gap-1">
      {rec.recording ? (
        <Button variant="destructive" onClick={rec.stop}>
          <Square /> Terminer ({rec.seconds} s)
        </Button>
      ) : (
        <Button
          variant="outline"
          disabled={busy || left === 0}
          onClick={() => void rec.start()}
          title="Exemple : « Achat particulier, Peugeot 208 1.2 PureTech Allure, immatriculée GK-119-TZ, 46 500 km, essence, achetée 11 200 euros à Martin Thomas, carte d'identité… »"
        >
          <Mic /> {busy ? "Lecture de la dictée…" : "Dicter un véhicule"}
        </Button>
      )}
      {left !== null && (
        <span className="text-[11px] text-muted-foreground">
          {left} dictée{left > 1 ? "s" : ""} restante{left > 1 ? "s" : ""} ce mois-ci
        </span>
      )}
      {(rec.error || error) && (
        <span role="alert" className="max-w-xs text-right text-xs text-destructive">
          {rec.error || error}
        </span>
      )}
    </div>
  );
}
