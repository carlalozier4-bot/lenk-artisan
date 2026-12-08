import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Tâche quotidienne : relances de paiement aux voyageurs et libération des séjours impayés (si activée par l'établissement). */
async function run(request: Request) {
  const denied = await authenticateCronRequest(request);
  if (denied) return denied;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { runPaymentRoutine, runTaxReminders } = await import("@/lib/hotel-payments.server");
  const { siteOrigin } = await import("@/lib/team.server");
  const origin = siteOrigin() || new URL(request.url).origin;
  return Response.json({ payments: await runPaymentRoutine(supabaseAdmin as never, origin), tax: await runTaxReminders(supabaseAdmin as never, origin) });
}
export const Route = createFileRoute("/api/cron-hotel-payments")({
  server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } },
});
