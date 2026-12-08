import { createFileRoute } from "@tanstack/react-router";
import { planningIcs } from "@/lib/planning-ics";

/** Flux iCalendar du planning, protégé par un jeton secret propre à l'entreprise. Google Agenda, Apple Calendrier et Outlook s'y abonnent par URL. */
async function run(request: Request) {
  const token = new URL(request.url).searchParams.get("t") ?? "";
  if (!/^[0-9a-f]{48}$/.test(token)) return new Response("Introuvable", { status: 404 });
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
  const feed = await db.from("calendar_feeds").select("company_id").eq("token", token).maybeSingle();
  if (feed.error || !feed.data) return new Response("Introuvable", { status: 404 });
  const cid = String((feed.data as { company_id: string }).company_id);
  const [co, pr] = await Promise.all([
    db.from("companies").select("name").eq("id", cid).single(),
    db.from("projects").select("id,code,name,address,start_date,end_date,status").eq("company_id", cid).limit(2000),
  ]);
  if (co.error || pr.error) return new Response("Erreur lecture", { status: 500 });
  const rows = (pr.data ?? []) as Record<string, unknown>[];
  const ics = planningIcs(rows.map((p) => ({ id: String(p["id"]), code: String(p["code"] ?? ""), name: String(p["name"] ?? ""), address: String(p["address"] ?? ""), start: (p["start_date"] as string | null) ?? null, end: (p["end_date"] as string | null) ?? null, status: String(p["status"] ?? ""), who: "" })), String((co.data as { name: string }).name));
  return new Response(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=300" } });
}

export const Route = createFileRoute("/api/calendar-feed")({ server: { handlers: { GET: ({ request }) => run(request) } } });
