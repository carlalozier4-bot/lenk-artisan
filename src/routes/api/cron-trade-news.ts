import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Chaque matin : ajoute au journal les nouvelles actualités de l'immobilier. */
async function run(request: Request) {
  const denied = await authenticateCronRequest(request);
  if (denied) return denied;
  try {
    const { refreshTradeNews } = await import("@/lib/trade-news.server");
    const c = new URL(request.url).searchParams.get("cat");
    const n = c === null ? undefined : Number(c);
    if (n !== undefined && !(Number.isInteger(n) && n >= 0 && n <= 6)) return new Response("Catégorie invalide", { status: 400 });
    return Response.json(await refreshTradeNews(undefined, n));
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "Erreur", { status: 500 });
  }
}
export const Route = createFileRoute("/api/cron-trade-news")({ server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } } });
