import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin, myMembership, requireOwner, subjectOf } from "./team.server";

const BUCKET = "site-photos";
const secret = () => {
  const s = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!s) throw new Error("Service photo indisponible.");
  return s;
};

type PhotoRow = { id: string; project_id: string; employee_id: string | null; worker_id?: string | null; storage_path: string; taken_at: string; lat: number | null; lng: number | null; accuracy_m: number | null; note: string; shared?: boolean };
const sign = async (svc: SupabaseClient, rows: PhotoRow[]) => {
  if (rows.length === 0) return new Map<string, string>();
  const { data } = await svc.storage.from(BUCKET).createSignedUrls(rows.map((r) => r.storage_path), 3600);
  return new Map((data ?? []).map((d) => [d.path ?? "", d.signedUrl ?? ""]));
};

/** Ouverture de la caméra : le serveur délivre un jeton court et à usage unique, requis pour envoyer la photo. */
export const startCapture = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const m = await myMembership(context.userId, "site_logs");
    if (!m) throw new Error("Droit d'ajouter des photos non accordé.");
    const { issueCaptureToken } = await import("./photo-token");
    return { token: issueCaptureToken(context.userId, secret()) };
  });

/** Envoi d'une photo prise en direct. L'heure est celle du serveur ; aucune modification ni suppression n'est possible ensuite. */
export const uploadPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    token: z.string().min(20).max(400),
    projectId: z.string().uuid(),
    image: z.string().max(4_000_000),
    note: z.string().trim().max(300).default(""),
    lat: z.number().min(-90).max(90).nullable().default(null),
    lng: z.number().min(-180).max(180).nullable().default(null),
    accuracy: z.number().min(0).max(100_000).nullable().default(null),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const m = await myMembership(context.userId, "site_logs");
    if (!m) throw new Error("Droit d'ajouter des photos non accordé.");
    const { readCaptureToken, jpegFromDataUrl } = await import("./photo-token");
    const tok = readCaptureToken(data.token, context.userId, secret());
    if (!tok) throw new Error("La prise de vue a expiré : rouvrez l'appareil photo.");
    const bytes = jpegFromDataUrl(data.image);
    if (!bytes) throw new Error("Photo non valide : reprenez-la avec l'appareil photo.");
    const project = await m.svc.from("projects").select("id,photos_auto_share").eq("id", data.projectId).eq("company_id", m.companyId).maybeSingle();
    if (!project.data) throw new Error("Chantier introuvable.");
    if (m.worker && !m.worker.projectIds.includes(data.projectId)) throw new Error("Ce chantier ne fait pas partie de vos chantiers.");
    if (!subjectOf(m)) throw new Error("Votre fiche n'est pas liée : prévenez votre responsable.");
    const { createHash, randomUUID } = await import("node:crypto");
    const path = `${m.companyId}/${data.projectId}/${randomUUID()}.jpg`;
    const up = await m.svc.storage.from(BUCKET).upload(path, bytes, { contentType: "image/jpeg", upsert: false });
    if (up.error) throw new Error("Photo non enregistrée, réessayez.");
    const row = await m.svc.from("site_photos").insert({ company_id: m.companyId, project_id: data.projectId, employee_id: m.employee?.id ?? null, worker_id: m.worker?.id ?? null, user_id: context.userId, storage_path: path, sha256: createHash("sha256").update(bytes).digest("hex"), capture_nonce: tok.nonce, lat: data.lat, lng: data.lng, accuracy_m: data.accuracy, note: data.note, ...((project.data as { photos_auto_share?: boolean } | null)?.photos_auto_share ? { shared: true, shared_at: new Date().toISOString() } : {}) });
    if (row.error) {
      await m.svc.storage.from(BUCKET).remove([path]);
      throw new Error(row.error.code === "23505" ? "Cette prise de vue a déjà été envoyée : rouvrez l'appareil photo." : "Photo non enregistrée, réessayez.");
    }
    return { ok: true };
  });

/** Mes photos (lecture seule, sans suppression). */
export const listMyPhotos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const m = await myMembership(context.userId, "site_logs");
    if (!m) return [];
    const r = await m.svc.from("site_photos").select("id,project_id,employee_id,storage_path,taken_at,lat,lng,accuracy_m,note").eq("user_id", context.userId).order("taken_at", { ascending: false }).limit(24);
    const rows = (r.data ?? []) as PhotoRow[], urls = await sign(m.svc, rows);
    const projects = await m.svc.from("projects").select("id,name").eq("company_id", m.companyId);
    const names = new Map(((projects.data ?? []) as Array<{ id: string; name: string }>).map((p) => [p.id, p.name]));
    return rows.map((p) => ({ id: p.id, url: urls.get(p.storage_path) ?? "", project: names.get(p.project_id) ?? "", takenAt: p.taken_at, note: p.note }));
  });

/** Photos de chantier pour le dirigeant. */
export const listSitePhotos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), projectId: z.string().uuid().nullable().default(null), onlyExternal: z.boolean().default(false) }).parse(v))
  .handler(async ({ data, context }) => {
    await requireOwner(context.supabase as unknown as SupabaseClient, context.userId, data.companyId);
    const svc = await admin();
    let q = svc.from("site_photos").select("id,project_id,employee_id,worker_id,storage_path,taken_at,lat,lng,accuracy_m,note,shared").eq("company_id", data.companyId);
    if (data.projectId) q = q.eq("project_id", data.projectId);
    if (data.onlyExternal) q = q.not("worker_id", "is", null);
    const r = await q.order("taken_at", { ascending: false }).limit(120);
    const rows = (r.data ?? []) as PhotoRow[], urls = await sign(svc, rows);
    const [projects, employees, workers] = await Promise.all([svc.from("projects").select("id,name").eq("company_id", data.companyId), svc.from("employees").select("id,name").eq("company_id", data.companyId), svc.from("external_workers").select("id,display_name").eq("company_id", data.companyId)]);
    const wn = new Map(((workers.data ?? []) as Array<{ id: string; display_name: string }>).map((w) => [w.id, w.display_name]));
    const pn = new Map(((projects.data ?? []) as Array<{ id: string; name: string }>).map((p) => [p.id, p.name]));
    const en = new Map(((employees.data ?? []) as Array<{ id: string; name: string }>).map((e) => [e.id, e.name]));
    return {
      projects: [...pn].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
      photos: rows.map((p) => ({ id: p.id, url: urls.get(p.storage_path) ?? "", projectId: p.project_id, project: pn.get(p.project_id) ?? "", by: p.employee_id ? en.get(p.employee_id) ?? "" : p.worker_id ? wn.get(p.worker_id) ?? "" : "", takenAt: p.taken_at, lat: p.lat, lng: p.lng, accuracy: p.accuracy_m, note: p.note, shared: Boolean(p.shared) })),
    };
  });

/** Le dirigeant choisit, photo par photo, ce que le client voit dans son portail (si un lien portail existe pour ce chantier). */
export const setPhotoShared = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), photoId: z.string().uuid(), shared: z.boolean() }).parse(v))
  .handler(async ({ data, context }) => {
    await requireOwner(context.supabase as unknown as SupabaseClient, context.userId, data.companyId);
    const svc = await admin();
    const done = await svc.from("site_photos").update({ shared: data.shared, shared_at: data.shared ? new Date().toISOString() : null }).eq("id", data.photoId).eq("company_id", data.companyId).select("id");
    if (done.error || !done.data?.length) throw new Error("Partage non modifié.");
    return { ok: true };
  });
