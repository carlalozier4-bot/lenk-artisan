import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { MAX_REMINDERS, REMINDER_AFTER_DAYS, SIGN_LINK_VALID_DAYS, newSignToken, reminderDue, sha256Hex } from "@/lib/quote-sign";

type Row = Record<string, unknown>;
async function run(request: Request) {
  const denied = await authenticateCronRequest(request);
  if (denied) return denied;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
  const { sendEmail, siteOrigin } = await import("@/lib/email.server");
  const cutoff = new Date(Date.now() - REMINDER_AFTER_DAYS * 86400000).toISOString();
  const found = await db.from("quotes").select("*").eq("status", "Envoyé").not("sent_at", "is", null).lt("sent_at", cutoff).lt("reminder_count", MAX_REMINDERS).limit(200);
  if (found.error) return new Response("Erreur lecture", { status: 500 });
  const { raiseAlert } = await import("@/lib/owner-alerts.server");
  const out = { due: 0, emailed: 0, manual: 0, failed: 0, alerts: 0 };
  for (const q of (found.data ?? []) as Row[]) {
    if (!reminderDue(q as never)) continue;
    out.due++;
    const who = async () => String(((await db.from("clients").select("name").eq("id", String(q["client_id"] ?? "")).maybeSingle()).data as Row | null)?.["name"] ?? "le client");
    if (q["sent_channel"] !== "email") { out.manual++; await raiseAlert(db, { companyId: String(q["company_id"]), kind: "devis_relance_manuelle", refId: String(q["id"]), level: String(Number(q["reminder_count"] ?? 0)), title: `Relance à envoyer — devis ${String(q["number"])}`, message: `${await who()} n’a pas répondu depuis 30 jours (canal ${String(q["sent_channel"])}). Cliquez « Relancer » dans Devis.` }); out.alerts++; continue; } // WhatsApp/SMS : la relance est préparée dans l'application, un clic.
    try {
      const [client, company] = await Promise.all([db.from("clients").select("*").eq("id", String(q["client_id"])).single(), db.from("companies").select("*").eq("id", String(q["company_id"])).single()]);
      const c = client.data as Row | null, co = company.data as Row | null;
      if (!c || !co || !String(c["email"] ?? "").trim()) { out.failed++; continue; }
      const token = newSignToken();
      const up = await db.from("quotes").update({ sign_token_hash: await sha256Hex(token), sign_token_expires: new Date(Date.now() + SIGN_LINK_VALID_DAYS * 86400000).toISOString(), reminder_sent_at: new Date().toISOString(), reminder_count: Number(q["reminder_count"] ?? 0) + 1 }).eq("id", q["id"]).eq("status", "Envoyé").select("id").maybeSingle();
      if (up.error || !up.data) { out.failed++; continue; }
      const link = `${siteOrigin(new URL(request.url).origin)}/signer#${token}`;
      await sendEmail({ to: String(c["email"]), subject: `Rappel · Devis ${String(q["number"])} — ${String(co["name"])}`, text: `Bonjour ${String(c["first_name"] ?? "")} ${String(c["name"])},\n\nNous revenons vers vous au sujet de notre devis ${String(q["number"])} « ${String(q["name"])} ».\nVous pouvez le consulter et le signer en ligne :\n${link}\n\nN'hésitez pas à nous contacter pour toute question.\n\n${String(co["name"])}\n${String(co["phone"] ?? "")}`, replyTo: String(co["email"] ?? "") || undefined, fromName: String(co["name"]) });
      await db.from("quote_events").insert({ company_id: q["company_id"], quote_id: q["id"], event: "relance", detail: { channel: "email", automatique: true } });
      out.emailed++;
    } catch { out.failed++; }
  }
  // Devis resté sans réponse après toutes les relances : on prévient le dirigeant (appel / classement).
  const exhausted = await db.from("quotes").select("*").eq("status", "Envoyé").gte("reminder_count", MAX_REMINDERS).not("reminder_sent_at", "is", null).lt("reminder_sent_at", cutoff).limit(200);
  for (const q of (exhausted.data ?? []) as Row[]) {
    const name = String(((await db.from("clients").select("name").eq("id", String(q["client_id"] ?? "")).maybeSingle()).data as Row | null)?.["name"] ?? "le client");
    await raiseAlert(db, { companyId: String(q["company_id"]), kind: "devis_sans_reponse", refId: String(q["id"]), title: `Devis ${String(q["number"])} sans réponse`, message: `${name} n’a pas répondu après ${MAX_REMINDERS} relances : appelez-le ou classez le devis en « Refusé ».` });
    out.alerts++;
  }
  return Response.json(out);
}

export const Route = createFileRoute("/api/cron-quote-reminders")({ server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } } });
