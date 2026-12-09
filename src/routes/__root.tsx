import { AppInstallPrompt } from "@/components/app/AppInstallPrompt";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  redirect,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
  useRouterState,
} from "@tanstack/react-router";
import { isHiddenPath } from "@/lib/hidden-routes";
import { useEffect, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportError } from "../lib/error-reporting";
import { SidebarProvider, SidebarTrigger, SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app/AppSidebar";
import { Toaster } from "@/components/ui/sonner";
import { SessionProvider, useSession } from "@/components/app/SessionProvider";
import { StandaloneNav } from "@/components/app/StandaloneNav";
import { PendingBell } from "@/components/app/PendingBell";
import { TermsGate } from "@/components/app/TermsGate";
import { WorkspaceBody } from "@/components/app/WorkspaceBody";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { LogOut } from "lucide-react";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // Pages d'autres versions métier : jamais accessibles ici, même en tapant leur adresse.
  beforeLoad: ({ location }) => {
    if (isHiddenPath(location.pathname)) throw redirect({ href: "/app" });
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "LENK OS — Gestion du négoce automobile & VO" },
      { name: "description", content: "Logiciel de gestion du négoce automobile et des véhicules d'occasion : livre de police, stock VO, coût de revient et marges, frais d'atelier, démarches SIV, TVA sur marge, garanties, facturation et trésorerie." },
      { name: "author", content: "LENK OS" },
      { property: "og:title", content: "LENK OS — Négoce automobile & VO" },
      { property: "og:description", content: "Logiciel de gestion du négoce automobile et des véhicules d'occasion : livre de police, stock VO, coût de revient et marges, frais d'atelier, démarches SIV, TVA sur marge, garanties, facturation et trésorerie." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&family=JetBrains+Mono:wght@500&family=Sora:wght@400;500;600;700&family=Manrope:wght@400;500;600;700&display=swap" },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "apple-touch-icon", href: "/lenk-mark.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  // Application installable : service worker minimal (aucune donnée privée mise en cache, voir public/sw.js).
  useEffect(() => { if (import.meta.env.PROD && "serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => undefined); }, []);
  return <QueryClientProvider client={queryClient}><SessionProvider><StandaloneNav/><ApplicationShell/><TermsGate/><AppInstallPrompt/><Toaster/></SessionProvider></QueryClientProvider>;
}

function ApplicationShell() {
  const location = useRouterState({select:r=>r.location});
  const { session } = useSession();
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const publicPage = location.pathname === "/" || location.pathname.startsWith("/auth") || location.pathname === "/onboarding" || location.pathname === "/client-portal" || location.pathname === "/espace-locataire" || location.pathname === "/espace-proprietaire" || location.pathname === "/espace-client" || location.pathname === "/suivi" || location.pathname === "/signer" || location.pathname === "/sejour" || location.pathname === "/reserver" || location.pathname === "/rejoindre" || location.pathname === "/mon-espace" || location.pathname === "/cgu" || location.pathname === "/tarifs" || location.pathname === "/precommande" || location.pathname === "/retractation";
  const demo = location.search.demo === true;
  // Pendant la déconnexion on masque l'application : sans session elle s'afficherait un instant en mode démonstration.
  const [signingOut,setSigningOut]=useState(false);
  // L'écran « Déconnexion… » ne sert que jusqu'à l'arrivée sur une page publique ; ensuite il doit disparaître, sinon la démo reste bloquée dessus.
  useEffect(()=>{if(publicPage&&signingOut)setSigningOut(false);},[publicPage,signingOut]);
  async function signOut(){setSigningOut(true);try{await queryClient.cancelQueries();queryClient.clear();await supabase.auth.signOut();await router.navigate({to:"/auth",replace:true});}catch(e){setSigningOut(false);throw e;}}
  if(publicPage)return <Outlet/>;
  if(signingOut)return <div role="status" className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">Déconnexion…</div>;

  return (
    <>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <SidebarProvider>
        <div className="flex min-h-screen w-full">
          <AppSidebar />
          <SidebarInset className="min-w-0">
            <header className="sticky top-0 z-10 flex h-12 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur">
              <SidebarTrigger />
              <span className="text-xs text-muted-foreground">LENK OS · Artisans & créateurs</span>
              {session&&!demo&&<span className="ml-auto"><PendingBell/></span>}<span className={`${session&&!demo?"":"ml-auto "}rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success`}>{demo?"Démo · lecture seule":session?"Compte entreprise":"Connexion requise"}</span>{demo&&<Button asChild size="sm" variant="outline"><Link to="/">Quitter la démo</Link></Button>}
              {session && <Button size="icon" variant="ghost" title="Se déconnecter" aria-label="Se déconnecter" onClick={signOut}><LogOut/></Button>}
            </header>
            <main className="mx-auto w-full max-w-[1500px] p-4 md:p-6">
              <WorkspaceBody><Outlet /></WorkspaceBody>
            </main>
          </SidebarInset>
        </div>
      </SidebarProvider>
    </>
  );
}
