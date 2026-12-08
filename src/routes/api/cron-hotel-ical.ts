import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Tâche planifiée (toutes les 30 minutes) : relit les calendriers Airbnb, Booking.com… de tous les établissements. */
async function run(request: Request) {
  const denied = await authenticateCronRequest(request);
  if (denied) return denied;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { syncLinks } = await import("@/lib/hotel-ical.server");
  const results = await syncLinks(supabaseAdmin as never);
  return Response.json({
    links: results.length,
    created: results.reduce((a, r) => a + r.created, 0),
    moved: results.reduce((a, r) => a + r.moved, 0),
    cancelled: results.reduce((a, r) => a + r.cancelled, 0),
    errors: results.filter((r) => r.status === "Erreur").length,
  });
}

export const Route = createFileRoute("/api/cron-hotel-ical")({
  server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } },
});
