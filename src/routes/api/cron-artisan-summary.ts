import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Chaque jour vers 8 h, heure de Paris (netlify/functions/artisan-summary.mts) : résumé du matin des entreprises qui l'ont activé. */
async function run(request: Request) {
  const denied = await authenticateCronRequest(request);
  if (denied) return denied;
  const { admin } = await import("@/lib/team.server");
  const { sendArtMorningSummary } = await import("@/lib/artisan-mail.server");
  const db = (await admin()) as unknown as import("@/lib/artisan-persist").ArtDb;
  const { data } = await db
    .from("art_settings")
    .select("company_id")
    .eq("morning_summary", true)
    .limit(5000);
  const out = { companies: 0, sent: 0, failed: 0 };
  for (const r of (data ?? []) as { company_id: string }[]) {
    out.companies++;
    try {
      if (await sendArtMorningSummary(db, r.company_id)) out.sent++;
    } catch {
      out.failed++;
    }
  }
  return Response.json(out);
}

export const Route = createFileRoute("/api/cron-artisan-summary")({
  server: { handlers: { POST: ({ request }) => run(request), GET: ({ request }) => run(request) } },
});
