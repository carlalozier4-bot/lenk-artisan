import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin, requireOwner } from "./team.server";

const BUCKET = "employee-documents";
export type EmployeeDocument = { id: string; employee_id: string; kind: string; title: string; file_name: string; mime: string; size_bytes: number; valid_until: string | null; created_at: string };
const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide");
const MIMES = ["application/pdf", "image/png", "image/jpeg", "image/webp"];

async function ownerScope(context: { supabase: unknown; userId: string }, companyId: string, employeeId?: string) {
  await requireOwner(context.supabase as SupabaseClient, context.userId, companyId);
  const svc = await admin();
  if (employeeId) {
    const e = await svc.from("employees").select("id").eq("company_id", companyId).eq("id", employeeId).maybeSingle();
    if (!e.data) throw new Error("Salarié introuvable.");
  }
  return svc;
}

export const listEmployeeDocuments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, employeeId: uuid }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await ownerScope(context, data.companyId, data.employeeId);
    const r = await svc.from("employee_documents").select("id,employee_id,kind,title,file_name,mime,size_bytes,valid_until,created_at").eq("company_id", data.companyId).eq("employee_id", data.employeeId).order("created_at", { ascending: false });
    if (r.error) throw new Error("Documents inaccessibles");
    return (r.data ?? []) as EmployeeDocument[];
  });

export const uploadEmployeeDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    companyId: uuid, employeeId: uuid,
    kind: z.enum(["diplome", "avis_aptitude", "habilitation", "contrat", "identite", "autre"]),
    title: z.string().trim().min(1, "Donnez un titre au document").max(200),
    validUntil: day.nullable().default(null), fileName: z.string().trim().max(200).default(""),
    dataUrl: z.string().regex(/^data:[a-z/+.-]+;base64,[A-Za-z0-9+/=]+$/, "Fichier invalide").max(6_000_000),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await ownerScope(context, data.companyId, data.employeeId);
    const comma = data.dataUrl.indexOf(","), mime = data.dataUrl.slice(5, data.dataUrl.indexOf(";"));
    if (!MIMES.includes(mime)) throw new Error("Format non pris en charge : PDF, PNG, JPEG ou WebP.");
    const bytes = Buffer.from(data.dataUrl.slice(comma + 1), "base64");
    if (bytes.length < 100 || bytes.length > 4_200_000) throw new Error("Fichier trop léger ou trop lourd (4 Mo maximum).");
    const safe = data.fileName.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-80) || "document";
    const path = `${data.companyId}/${data.employeeId}/${crypto.randomUUID()}-${safe}`;
    const up = await svc.storage.from(BUCKET).upload(path, bytes, { contentType: mime });
    if (up.error) throw new Error("Fichier non conservé, réessayez.");
    const ins = await svc.from("employee_documents").insert({ company_id: data.companyId, employee_id: data.employeeId, kind: data.kind, title: data.title, file_name: data.fileName, storage_path: path, mime, size_bytes: bytes.length, valid_until: data.validUntil, uploaded_by: context.userId }).select("id").single();
    if (ins.error) { await svc.storage.from(BUCKET).remove([path]); throw new Error("Document non enregistré, réessayez."); }
    return { id: (ins.data as { id: string }).id };
  });

export const employeeDocumentUrl = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, id: uuid }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await ownerScope(context, data.companyId);
    const d = await svc.from("employee_documents").select("storage_path,file_name").eq("company_id", data.companyId).eq("id", data.id).maybeSingle();
    const row = d.data as { storage_path: string; file_name: string } | null;
    if (!row) throw new Error("Document introuvable.");
    const u = await svc.storage.from(BUCKET).createSignedUrl(row.storage_path, 300, { download: row.file_name || true });
    if (u.error || !u.data) throw new Error("Lien indisponible, réessayez.");
    return { url: u.data.signedUrl };
  });

export const removeEmployeeDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, id: uuid }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await ownerScope(context, data.companyId);
    const d = await svc.from("employee_documents").select("storage_path").eq("company_id", data.companyId).eq("id", data.id).maybeSingle();
    const row = d.data as { storage_path: string } | null;
    if (!row) return;
    const del = await svc.from("employee_documents").delete().eq("company_id", data.companyId).eq("id", data.id);
    if (del.error) throw new Error("Suppression impossible.");
    await svc.storage.from(BUCKET).remove([row.storage_path]);
  });
