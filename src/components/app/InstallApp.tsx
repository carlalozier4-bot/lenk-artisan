import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/** Invite à installer l'application sur l'écran d'accueil : bouton natif sur Android/Chrome, consigne manuelle sur iPhone. N'apparaît pas une fois installée. */
export function InstallApp({ label = "Installer l’application" }: { label?: string }) {
  const [evt, setEvt] = useState<InstallEvent | null>(null), [installed, setInstalled] = useState(true), [ios, setIos] = useState(false), [help, setHelp] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setInstalled(standalone); setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as InstallEvent); };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt); window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);
  if (installed || (!evt && !ios)) return null;
  return (
    <div className="rounded-lg border bg-card p-3 text-sm">
      {evt ? <Button size="sm" onClick={() => void evt.prompt().then(() => evt.userChoice).then((c) => { if (c.outcome === "accepted") setInstalled(true); })}>{label}</Button> : <Button size="sm" variant="outline" onClick={() => setHelp(!help)}>{label}</Button>}
      {help && <p className="mt-2 text-muted-foreground">Sur iPhone : ouvrez cette page dans Safari, touchez le bouton Partager, puis « Sur l’écran d’accueil ».</p>}
    </div>
  );
}
