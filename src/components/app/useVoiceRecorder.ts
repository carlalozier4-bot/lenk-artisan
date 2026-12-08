import { useCallback, useEffect, useRef, useState } from "react";
import { AUDIO_MIMES, MAX_RECORDING_SECONDS } from "@/lib/voice";

/** Enregistrement micro (MediaRecorder) : arrêt automatique à la durée maximale, micro toujours libéré. */
export function useVoiceRecorder(onDone: (audio: Blob) => void) {
  const [recording, setRecording] = useState(false), [seconds, setSeconds] = useState(0), [error, setError] = useState("");
  const rec = useRef<MediaRecorder | null>(null), stream = useRef<MediaStream | null>(null), chunks = useRef<Blob[]>([]), tick = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const done = useRef(onDone); done.current = onDone;
  const release = useCallback(() => { if (tick.current) clearInterval(tick.current); stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; }, []);
  const stop = useCallback(() => { if (rec.current?.state === "recording") rec.current.stop(); release(); setRecording(false); }, [release]);
  useEffect(() => () => { if (rec.current?.state === "recording") { rec.current.ondataavailable = null; rec.current.onstop = null; rec.current.stop(); } release(); }, [release]);
  const start = useCallback(async () => {
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new Error("Enregistrement non disponible sur ce navigateur.");
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = AUDIO_MIMES.find((m) => MediaRecorder.isTypeSupported(m));
      const r = new MediaRecorder(stream.current, mime ? { mimeType: mime } : undefined);
      rec.current = r; chunks.current = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
      r.onstop = () => { release(); setRecording(false); const type = (r.mimeType || "audio/webm").split(";")[0] ?? "audio/webm"; done.current(new Blob(chunks.current, { type })); };
      r.start(); setRecording(true); setSeconds(0);
      tick.current = setInterval(() => setSeconds((s) => { if (s + 1 >= MAX_RECORDING_SECONDS) { stop(); } return s + 1; }), 1000);
    } catch (e) {
      release(); setRecording(false);
      setError(e instanceof Error && e.name === "NotAllowedError" ? "Microphone refusé : autorisez-le dans votre navigateur." : e instanceof Error ? e.message : "Microphone indisponible.");
    }
  }, [release, stop]);
  return { recording, seconds, error, start, stop };
}

export const blobToBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(",")[1] ?? ""); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });
