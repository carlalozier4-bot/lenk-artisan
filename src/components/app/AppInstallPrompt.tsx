import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Download, Globe, MonitorSmartphone, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
const KEY = "lenk-install-choice";
const DAYS = 30;
/** Pages qui ont leur propre application (équipe, client) ou qui ne doivent pas être interrompues. */
const SKIP = ["/sejour", "/reserver", "/mon-espace", "/client-portal", "/espace-locataire", "/espace-proprietaire", "/espace-client", "/suivi", "/signer", "/rejoindre", "/auth", "/onboarding"];

function remembered(): boolean {
  try { const t = Number(localStorage.getItem(KEY)); return Number.isFinite(t) && t > Date.now(); } catch { return false; }
}
function remember() { try { localStorage.setItem(KEY, String(Date.now() + DAYS * 86_400_000)); } catch { /* navigation privée : on reproposera */ } }

/**
 * Propose d'installer LENK OS comme une application.
 * - Ordinateur : bandeau « Installer sur le bureau » (raccourci qui s'ouvre dans sa propre fenêtre).
 * - Téléphone / tablette : choix entre rester sur la version web ou passer en mode application.
 * Ne s'affiche pas si l'application est déjà installée, et se tait 30 jours après un choix.
 */
export function AppInstallPrompt() {
  const path = useRouterState({ select: (r) => r.location.pathname });
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [open, setOpen] = useState(false);
  const [device, setDevice] = useState<"desktop" | "touch">("desktop");
  const [ios, setIos] = useState(false);
  const [help, setHelp] = useState(false);
  const skipped = SKIP.some((p) => path === p || path.startsWith(`${p}/`));

  useEffect(() => {
    if (skipped) return;
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone || remembered()) return;
    // Le manifeste de l'application n'est ajouté que sur les pages sans manifeste propre.
    if (!document.querySelector('link[rel="manifest"]')) { const l = document.createElement("link"); l.rel = "manifest"; l.href = "/manifest-app.webmanifest"; document.head.appendChild(l); }
    const touch = window.matchMedia("(pointer: coarse)").matches || /android|iphone|ipad|ipod/i.test(navigator.userAgent);
    setDevice(touch ? "touch" : "desktop");
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as InstallEvent); };
    const onInstalled = () => { setOpen(false); remember(); };
    window.addEventListener("beforeinstallprompt", onPrompt); window.addEventListener("appinstalled", onInstalled);
    // On laisse la page respirer avant de proposer.
    const t = window.setTimeout(() => setOpen(true), 6000);
    return () => { window.clearTimeout(t); window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, [skipped]);

  // Sur ordinateur, sans bouton natif disponible (Firefox, Safari), on ne propose rien : aucune consigne fiable à donner.
  if (!open || skipped || (device === "desktop" && !evt)) return null;
  const close = () => { remember(); setOpen(false); };
  async function install() {
    if (evt) { await evt.prompt(); const c = await evt.userChoice; if (c.outcome === "accepted") { remember(); setOpen(false); } else close(); }
    else setHelp(true);
  }

  if (device === "desktop") {
    return (
      <div role="dialog" aria-label="Installer LENK OS sur l'ordinateur" className="fixed bottom-5 right-5 z-50 w-[min(380px,calc(100vw-2.5rem))] rounded-xl border bg-card p-5 shadow-2xl">
        <button aria-label="Fermer" className="absolute right-3 top-3 text-muted-foreground" onClick={close}><X className="h-4 w-4" /></button>
        <div className="flex gap-3"><MonitorSmartphone className="mt-0.5 h-6 w-6 shrink-0 text-primary" /><div><p className="font-semibold">Installer LENK OS sur votre ordinateur</p><p className="mt-1 text-sm text-muted-foreground">Un raccourci sur votre bureau, et LENK OS s'ouvre dans sa propre fenêtre, comme une application. Rien à télécharger.</p></div></div>
        <div className="mt-4 flex gap-2"><Button size="sm" onClick={() => void install()}><Download />Installer</Button><Button size="sm" variant="ghost" onClick={close}>Plus tard</Button></div>
      </div>
    );
  }
  return (
    <div role="dialog" aria-label="Choisir le mode d'utilisation" className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t bg-card p-5 pb-7 shadow-2xl">
      <p className="flex items-center gap-2 font-semibold"><Smartphone className="h-5 w-5 text-primary" />Comment voulez-vous utiliser LENK OS ?</p>
      <p className="mt-1 text-sm text-muted-foreground">En mode application, LENK OS s'ouvre en plein écran depuis l'icône de votre écran d'accueil.</p>
      {help && ios && <p className="mt-3 rounded-md bg-muted p-3 text-sm">Touchez le bouton <strong>Partager</strong> de Safari, puis <strong>« Sur l'écran d'accueil »</strong>.</p>}
      {help && !ios && <p className="mt-3 rounded-md bg-muted p-3 text-sm">Ouvrez le menu de votre navigateur, puis choisissez <strong>« Installer l'application »</strong> ou <strong>« Ajouter à l'écran d'accueil »</strong>.</p>}
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Button onClick={() => void install()}><Download />Passer en mode app</Button>
        <Button variant="outline" onClick={close}><Globe />Rester sur la version web</Button>
      </div>
    </div>
  );
}
