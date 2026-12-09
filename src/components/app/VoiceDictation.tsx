import { useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { Button } from "@/components/ui/button";

type Rec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
};

function recognizer(): Rec | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => Rec;
    webkitSpeechRecognition?: new () => Rec;
  };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return C ? new C() : null;
}

/**
 * Bouton « Dicter » : la reconnaissance vocale du navigateur (Chrome, Edge, Safari, Android) transcrit en français,
 * puis onText reçoit la phrase complète. Rien n'est envoyé à LENK : c'est le téléphone / navigateur qui transcrit.
 */
export function DictateButton({
  onText,
  label = "Dicter",
  hint,
}: {
  onText: (t: string) => void;
  label?: string;
  hint?: string;
}) {
  const [on, setOn] = useState(false);
  const [msg, setMsg] = useState("");
  const rec = useRef<Rec | null>(null);
  const text = useRef("");
  function start() {
    const r = recognizer();
    if (!r) {
      setMsg(
        "La dictée n'est pas disponible sur ce navigateur : essayez Chrome (ordinateur ou Android) ou Safari.",
      );
      return;
    }
    text.current = "";
    r.lang = "fr-FR";
    r.interimResults = false;
    r.continuous = true;
    r.onresult = (e) => {
      text.current = Array.from(e.results)
        .map((x) => x[0]?.transcript ?? "")
        .join(" ")
        .trim();
      setMsg(`« ${text.current} »`);
    };
    r.onerror = (e) =>
      setMsg(
        e.error === "not-allowed"
          ? "Autorisez le micro pour ce site (icône à gauche de l'adresse)."
          : "Je n'ai pas compris, réessayez.",
      );
    r.onend = () => {
      setOn(false);
      if (text.current) onText(text.current);
    };
    rec.current = r;
    setMsg(hint ?? "Parlez, puis appuyez sur « Terminer ».");
    setOn(true);
    r.start();
  }
  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant={on ? "default" : "outline"}
        size="sm"
        onClick={() => (on ? rec.current?.stop() : start())}
      >
        {on ? <MicOff /> : <Mic />} {on ? "Terminer" : label}
      </Button>
      {msg && (
        <p role="status" className="text-xs text-muted-foreground">
          {msg}
        </p>
      )}
    </div>
  );
}
