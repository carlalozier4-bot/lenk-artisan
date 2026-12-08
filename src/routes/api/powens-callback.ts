import { createFileRoute } from "@tanstack/react-router";

/** Retour de la fenêtre sécurisée Powens : on rattache la banque à la société (via le jeton « state »), on récupère les mouvements, puis on renvoie vers l'application. */
export const Route = createFileRoute("/api/powens-callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const u = new URL(request.url);
        const back = (q: string) =>
          new Response(null, { status: 302, headers: { location: `/app?banque=${q}#banque` } });
        const state = u.searchParams.get("state");
        if (u.searchParams.get("error") || !state) return back("refusee");
        const p = await import("@/lib/powens.server");
        const companyId = await p.completeByState(state);
        if (!companyId) return back("expiree");
        try {
          await p.syncCompany(companyId);
        } catch {
          return back("erreur");
        }
        return back("ok");
      },
    },
  },
});
