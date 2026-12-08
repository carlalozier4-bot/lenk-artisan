import { createFileRoute } from "@tanstack/react-router";

/** Powens prévient quand de nouveaux mouvements sont disponibles. Authentification : jeton de l'utilisateur dans l'en-tête Authorization (Bearer), vérifié contre notre base. */
export const Route = createFileRoute("/api/powens-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = request.headers.get("authorization") ?? "";
        const token = auth.replace(/^Bearer\s+/i, "").trim();
        if (!token) return new Response("Non autorisé", { status: 401 });
        const p = await import("@/lib/powens.server");
        const companyId = await p.companyByToken(token);
        // Jeton inconnu (ancien utilisateur de test, connexion supprimée) : on acquitte sans rien traiter, sinon Powens suspend la livraison des notifications.
        if (!companyId) return new Response("ignoré", { status: 200 });
        try {
          await p.syncCompany(companyId);
        } catch {
          return new Response("erreur", { status: 500 });
        }
        return new Response("ok", { status: 200 });
      },
    },
  },
});
