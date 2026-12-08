import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { buildPhotoDigest } from "@/lib/photo-digest";

type Row = Record<string, unknown>;
/** Chaque fin de journée : un seul e-mail par client avec les nouvelles photos partagées de ses chantiers. */
async function run(request: Request) {
  const denied = await authenticateCronRequest(request);
  if (denied) return denied;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { sendEmail, siteOrigin } = await import("@/lib/email.server");
  const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
  const now = new Date(), dayAgo = new Date(now.getTime() - 86_400_000).toISOString();
  const [projects, photos, clients, companies, spaces, links] = await Promise.all([
    db.from("projects").select("id,company_id,client_id,name,photos_digest_at,vip_required,vip_paid_at").not("client_id", "is", null).limit(20000),
    db.from("site_photos").select("project_id,shared_at").eq("shared", true).not("shared_at", "is", null).gt("shared_at", new Date(now.getTime() - 3 * 86_400_000).toISOString()).limit(50000),
    db.from("clients").select("id,company_id,name,first_name,email").limit(20000),
    db.from("companies").select("id,name,email").limit(5000),
    db.from("client_space_links").select("company_id,client_id").is("revoked_at", null).limit(20000),
    db.from("client_portal_links").select("company_id,client_id,project_id").is("revoked_at", null).gt("expires_at", now.toISOString()).limit(20000),
  ]);
  if ([projects, photos, clients, companies, spaces, links].some((r) => r.error)) return new Response("Erreur lecture", { status: 500 });
  const hasAccess = (companyId: string, clientId: string, projectId: string) =>
    (spaces.data as Row[]).some((s) => s["company_id"] === companyId && s["client_id"] === clientId) || (links.data as Row[]).some((l) => l["project_id"] === projectId);
  const byClient = new Map<string, { company: Row; client: Row; items: Array<{ id: string; name: string; photos: number }> }>();
  for (const p of projects.data as Row[]) {
    const since = String(p["photos_digest_at"] ?? dayAgo);
    const n = (photos.data as Row[]).filter((x) => x["project_id"] === p["id"] && String(x["shared_at"]) > since).length;
    if (n === 0 || (p["vip_required"] && !p["vip_paid_at"]) || !hasAccess(String(p["company_id"]), String(p["client_id"]), String(p["id"]))) continue;
    const client = (clients.data as Row[]).find((c) => c["id"] === p["client_id"]), company = (companies.data as Row[]).find((c) => c["id"] === p["company_id"]);
    if (!client || !company || !String(client["email"] ?? "").includes("@")) continue;
    const entry = byClient.get(String(client["id"])) ?? { company, client, items: [] };
    entry.items.push({ id: String(p["id"]), name: String(p["name"]), photos: n });
    byClient.set(String(client["id"]), entry);
  }
  let sent = 0, failed = 0;
  for (const { company, client, items } of byClient.values()) {
    const mail = buildPhotoDigest(String(company["name"]), `${String(client["first_name"] ?? "")} ${String(client["name"] ?? "")}`.trim(), items.map((i) => ({ name: i.name, photos: i.photos })), `${siteOrigin()}/client-portal`);
    if (!mail) continue;
    try {
      await sendEmail({ to: String(client["email"]), subject: mail.subject, text: mail.text, replyTo: String(company["email"] ?? "") || undefined, fromName: String(company["name"]) });
      await db.from("projects").update({ photos_digest_at: now.toISOString() }).in("id", items.map((i) => i.id));
      sent++;
    } catch { failed++; }
  }
  return Response.json({ clients: byClient.size, sent, failed });
}

export const Route = createFileRoute("/api/cron-photo-digest")({ server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } } });
