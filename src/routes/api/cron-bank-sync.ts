import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** chaque jour à 7 h et 17 h Paris (netlify/functions/bank-sync.mts) : actualise les mouvements bancaires de toutes les entreprises connectées (filet de sécurité en plus des notifications Powens). */
async function run(request: Request) {
  const denied = await authenticateCronRequest(request);
  if (denied) return denied;
  const { admin } = await import("@/lib/team.server");
  const { syncCompany, powensConfigured } = await import("@/lib/powens.server");
  if (!powensConfigured()) return new Response("Powens non configuré");
  const found = await (await admin())
    .from("bank_connections")
    .select("company_id")
    .not("access_token", "is", null)
    .limit(500);
  const out = { companies: 0, added: 0, failed: 0 };
  for (const row of (found.data ?? []) as { company_id: string }[]) {
    out.companies++;
    try {
      out.added += (await syncCompany(row.company_id)).added;
    } catch {
      out.failed++;
    }
  }
  return Response.json(out);
}

export const Route = createFileRoute("/api/cron-bank-sync")({
  server: { handlers: { POST: ({ request }) => run(request), GET: ({ request }) => run(request) } },
});
