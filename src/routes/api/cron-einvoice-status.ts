import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { WATCHED_STATES } from "@/lib/einvoice-sync";

/** 4 fois par jour : récupère les factures fournisseurs reçues, relit les statuts des factures électroniques en cours (envoyée, reçue…) et alerte le dirigeant en cas de refus ou d'erreur. */
async function run(request: Request) {
  const denied = await authenticateCronRequest(request);
  if (denied) return denied;
  const { b2bConfigured } = await import("@/lib/b2brouter.server");
  if (!b2bConfigured()) return Response.json({ skipped: "B2BROUTER_API_KEY absente" });
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
  const since = new Date(Date.now() - 90 * 86400_000).toISOString();
  const subs = await db.from("einvoice_submissions").select("company_id,invoice_id,provider_invoice_id,state").in("state", [...WATCHED_STATES]).not("provider_invoice_id", "is", null).gte("created_at", since).order("checked_at", { ascending: true, nullsFirst: true }).limit(200);
  if (subs.error) return new Response("Erreur lecture", { status: 500 });
  const rows = (subs.data ?? []) as { company_id: string; invoice_id: string; provider_invoice_id: string; state: string }[];
  const numbers = new Map<string, string>();
  if (rows.length) { const inv = await db.from("invoices").select("id,number").in("id", rows.map((r) => r.invoice_id)); for (const i of (inv.data ?? []) as { id: string; number: string }[]) numbers.set(i.id, i.number); }
  const { syncSubmission } = await import("@/lib/einvoice-sync.server");
  let checked = 0, failed = 0;
  for (const r of rows) { try { await syncSubmission(db, r, numbers.get(r.invoice_id) ?? "—"); checked++; } catch { failed++; } }
  const inbox = await (await import("@/lib/einvoice-sync.server")).pullReceived(db);
  return Response.json({ checked, failed, inbox });
}
export const Route = createFileRoute("/api/cron-einvoice-status")({ server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } } });
