import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Toutes les heures (netlify/functions/garage-reminders.mts) : rappel par e-mail aux clients de l'atelier dont le rendez-vous est dans les 24 h. */
async function run(request: Request) {
  const denied = await authenticateCronRequest(request);
  if (denied) return denied;
  const { admin } = await import("@/lib/team.server");
  const { needsReminder } = await import("@/lib/garage");
  const { sendGarageAppointmentMail } = await import("@/lib/garage-mail.server");
  const db = (await admin()) as unknown as import("@/lib/auto-persist").AutoDb;
  const now = Date.now();
  const found = await db
    .from("auto_appointments")
    .select(
      "id,company_id,workshop,starts_at,service,vehicle_label,client_name,client_email,status,reminder_sent_at,created_at",
    )
    .is("reminder_sent_at", null)
    .gt("starts_at", new Date(now).toISOString())
    .lte("starts_at", new Date(now + 24 * 3_600_000).toISOString())
    .limit(1000);
  type Row = Parameters<typeof needsReminder>[0] & { id: string; company_id: string };
  const rows = (found.data ?? []) as Row[];
  const off = new Set<string>();
  const companies = [...new Set(rows.map((r) => r.company_id))];
  if (companies.length) {
    const s = await db
      .from("auto_settings")
      .select("company_id,reminder_email")
      .in("company_id", companies);
    for (const x of (s.data ?? []) as { company_id: string; reminder_email: boolean }[])
      if (x.reminder_email === false) off.add(x.company_id);
  }
  const out = { due: 0, sent: 0, failed: 0 };
  for (const r of rows) {
    if (off.has(r.company_id) || !needsReminder(r, now)) continue;
    out.due++;
    try {
      if (await sendGarageAppointmentMail(db, r as never, "reminder")) out.sent++;
    } catch {
      out.failed++;
    }
  }
  return Response.json(out);
}

export const Route = createFileRoute("/api/cron-garage-reminders")({
  server: { handlers: { POST: ({ request }) => run(request), GET: ({ request }) => run(request) } },
});
