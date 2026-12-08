import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { buildReminderMessage, levelDue } from "@/lib/invoice-reminders";
import { remainingDue } from "@/lib/follow-up";

type Row = Record<string, unknown>;
const eur = (n: number) => `${n.toFixed(2).replace(".", ",")} €`;

async function run(request: Request) {
  const denied = await authenticateCronRequest(request);
  if (denied) return denied;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
  const { sendEmail, siteOrigin } = await import("@/lib/email.server");
  const { raiseAlert, sendAlertDigests } = await import("@/lib/owner-alerts.server");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
  const horizon = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
  const found = await db.from("invoices").select("*").in("status", ["Émise", "Partiellement payée", "En retard"]).not("due_date", "is", null).not("issue_date", "is", null).lte("due_date", horizon).limit(500);
  if (found.error) return new Response("Erreur lecture", { status: 500 });
  const invoices = (found.data ?? []) as Row[];
  const ids = invoices.map(i => String(i["id"]));
  const [rec, cred, logs] = ids.length ? await Promise.all([
    db.from("invoice_receipts").select("*").in("invoice_id", ids),
    db.from("invoices").select("*").in("credit_for_invoice_id", ids),
    db.from("invoice_reminder_log").select("invoice_id,level").in("invoice_id", ids),
  ]) : [{ data: [] }, { data: [] }, { data: [] }];
  const receipts = (rec.data ?? []) as never[], credits = (cred.data ?? []) as Row[], done = (logs.data ?? []) as Row[];
  const out = { checked: invoices.length, emailed: 0, alerts: 0, skipped: 0, failed: 0 };
  const companies = new Map<string, Row | null>();
  for (const inv of invoices) {
    const cid = String(inv["company_id"]);
    if (!companies.has(cid)) companies.set(cid, (await db.from("companies").select("*").eq("id", cid).single()).data as Row | null);
    const co = companies.get(cid);
    if (!co) continue;
    const balance = remainingDue(inv as never, receipts, [inv, ...credits] as never);
    if (balance <= 0) continue;
    const doneKeys = new Set(done.filter(d => d["invoice_id"] === inv["id"]).map(d => String(d["level"])));
    const level = levelDue(String(inv["due_date"]), today, doneKeys);
    if (!level) continue;
    const client = inv["client_id"] ? (await db.from("clients").select("*").eq("id", String(inv["client_id"])).single()).data as Row | null : null;
    const project = inv["project_id"] ? (await db.from("projects").select("name").eq("id", String(inv["project_id"])).single()).data as Row | null : null;
    const number = String(inv["number"] ?? inv["name"]);
    const clientName = String(client?.["name"] ?? "client");
    const log = (channel: string, automatic: boolean, detail: Row = {}) => db.from("invoice_reminder_log").insert({ company_id: cid, invoice_id: inv["id"], level: level.key, channel, automatic, detail });
    if (level.alertOwner) {
      await raiseAlert(db, { companyId: cid, kind: "facture_impayee", refId: String(inv["id"]), level: level.key, title: `${level.label} — ${number}`, message: `${clientName} doit encore ${eur(balance)} (échéance ${String(inv["due_date"])}).${level.ownerHint}` });
      out.alerts++;
    }
    if (!level.auto || co["auto_reminders"] === false) { await log("alerte", false); out.skipped++; continue; }
    const email = String(client?.["email"] ?? "").trim();
    if (!client || !email) {
      await raiseAlert(db, { companyId: cid, kind: "relance_manuelle", refId: String(inv["id"]), level: level.key, title: `Relance à faire à la main — ${number}`, message: `${clientName} n’a pas d’adresse email : appelez ou écrivez-lui (reste dû ${eur(balance)}).` });
      await log("alerte", false); out.alerts++; continue;
    }
    try {
      const text = buildReminderMessage({ level, stored: co["reminder_templates"], balance, due: String(inv["due_date"]), today, rate: Number(inv["late_payment_rate"] ?? co["late_payment_rate"] ?? 0), clientType: String(client["client_type"] ?? ""), values: { client: clientName, facture: number, chantier: String(project?.["name"] ?? inv["name"]), echeance: String(inv["due_date"]), montant: eur(balance), entreprise: String(co["sender_name"] || co["name"]), contact: [co["reply_to_email"] || co["email"], co["phone"]].filter(Boolean).join(" · ") } });
      await sendEmail({ to: email, subject: `${level.offset < 0 ? "Rappel d’échéance" : "Facture impayée"} · ${number} — ${String(co["name"])}`, text, replyTo: String(co["reply_to_email"] || co["email"] || "") || undefined, fromName: String(co["sender_name"] || co["name"]) });
      await log("email", true); out.emailed++;
    } catch { out.failed++; }
  }
  const digests = await sendAlertDigests(db, siteOrigin(new URL(request.url).origin));
  return Response.json({ ...out, digests });
}

export const Route = createFileRoute("/api/cron-invoice-reminders")({ server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } } });
