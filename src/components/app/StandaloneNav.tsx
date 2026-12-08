import { useEffect, useState } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Home, RotateCw } from "lucide-react";

/** Vrai quand le site est ouvert comme application installée (fenêtre sans barre d'adresse ni bouton retour du navigateur). */
export const isStandalone = () => typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

/** Page d'accueil de l'application installée selon l'espace dans lequel on se trouve. */
export const homeFor = (pathname: string) => (pathname.startsWith("/mon-espace") ? "/mon-espace" : pathname.startsWith("/client-portal") ? "/client-portal" : pathname.startsWith("/espace-locataire") ? "/espace-locataire" : pathname.startsWith("/espace-client") ? "/espace-client" : pathname.startsWith("/espace-proprietaire") ? "/espace-proprietaire" : "/");

/** Barre retour / avancer / accueil, affichée uniquement dans l'application installée. */
export function StandaloneNav() {
  const router = useRouter(), pathname = useRouterState({ select: (s) => s.location.pathname });
  const [standalone, setStandalone] = useState(false), [canBack, setCanBack] = useState(false);
  useEffect(() => {
    setStandalone(isStandalone());
    const mq = window.matchMedia("(display-mode: standalone)"), on = () => setStandalone(isStandalone());
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  useEffect(() => { setCanBack(router.history.canGoBack()); }, [router, pathname]);
  if (!standalone) return null;
  const home = homeFor(pathname), atHome = pathname === home;
  const btn = "inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-accent disabled:opacity-40 disabled:hover:bg-transparent";
  return (
    <nav aria-label="Navigation de l’application" className="flex items-center gap-1 border-b bg-background px-2 py-1" style={{ paddingTop: "max(0.25rem, env(safe-area-inset-top))" }}>
      <button type="button" className={btn} title="Retour" aria-label="Retour" disabled={!canBack} onClick={() => router.history.back()}><ArrowLeft className="h-5 w-5" /></button>
      <button type="button" className={btn} title="Avancer" aria-label="Avancer" onClick={() => router.history.forward()}><ArrowRight className="h-5 w-5" /></button>
      <button type="button" className={btn} title="Accueil" aria-label="Accueil" disabled={atHome} onClick={() => void router.navigate({ to: home })}><Home className="h-5 w-5" /></button>
      <button type="button" className={`${btn} ml-auto`} title="Actualiser la page" aria-label="Actualiser la page" onClick={() => window.location.reload()}><RotateCw className="h-4 w-4" /></button>
    </nav>
  );
}
