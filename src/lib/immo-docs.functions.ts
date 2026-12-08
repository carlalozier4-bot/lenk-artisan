import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ImmoDb } from "./immo-persist";

const db = (context: { supabase: unknown }) => context.supabase as ImmoDb;
const BUCKET = "immo-docs";
const MAX_B64 = Math.ceil((8 * 1024 * 1024 * 4) / 3) + 8;
export const DOC_KINDS = [
  "quittance",
  "recu",
  "bail_modele",
  "bail_signe",
  "edl_modele",
  "edl_signe",
  "courrier",
  "assurance",
] as const;

/** Archive un PDF (quittance, reçu, bail, bail signé) dans le coffre privé et en garde la trace. */
export const saveImmoDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        leaseId: z.string().uuid(),
        callId: z.string().uuid().optional(),
        inspectionId: z.string().uuid().optional(),
        kind: z.enum(DOC_KINDS),
        label: z.string().trim().min(1).max(200),
        period: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        amount: z.number().min(0).max(10_000_000).optional(),
        pdf: z.string().min(100).max(MAX_B64),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    // Le bail doit appartenir à l'agence (lecture soumise aux droits de l'utilisateur).
    const lease = await s
      .from("immo_leases")
      .select("id")
      .eq("id", data.leaseId)
      .eq("company_id", data.companyId)
      .maybeSingle();
    if (!lease.data) throw new Error("Bail introuvable.");
    if (data.callId && (data.kind === "quittance" || data.kind === "recu")) {
      const dup = await s
        .from("immo_documents")
        .select("id")
        .eq("company_id", data.companyId)
        .eq("call_id", data.callId)
        .eq("kind", data.kind)
        .eq("amount", data.amount ?? 0)
        .maybeSingle();
      if (dup.data) return { id: String(dup.data.id), already: true };
    }
    // État des lieux signé sur papier : même exigence que la signature à l'écran (photo + relecture de chaque pièce).
    if (data.kind === "edl_signe" && data.inspectionId) {
      const rooms = await s
        .from("immo_inspection_rooms")
        .select("photo_paths,reviewed")
        .eq("company_id", data.companyId)
        .eq("inspection_id", data.inspectionId);
      const list = (rooms.data ?? []) as { photo_paths: string[]; reviewed: boolean }[];
      if (!list.length)
        throw new Error(
          "Faites d'abord le relevé pièce par pièce (photo obligatoire dans chaque pièce).",
        );
      if (list.some((r) => r.photo_paths.length < 1 || !r.reviewed))
        throw new Error(
          "Chaque pièce doit avoir au moins 1 photo et être validée avant de déposer le signé.",
        );
    }
    const bytes = Uint8Array.from(atob(data.pdf), (c) => c.charCodeAt(0));
    if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-")
      throw new Error("Le fichier doit être un PDF.");
    if (bytes.byteLength > 8 * 1024 * 1024) throw new Error("Fichier trop lourd (8 Mo maximum).");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const svc = supabaseAdmin as unknown as SupabaseClient;
    const path = `${data.companyId}/${data.leaseId}/${Date.now()}-${data.kind}.pdf`;
    const up = await svc.storage
      .from(BUCKET)
      .upload(path, new Blob([bytes], { type: "application/pdf" }), {
        contentType: "application/pdf",
        upsert: false,
      });
    if (up.error) throw new Error("Archivage impossible, réessayez.");
    const ins = await s
      .from("immo_documents")
      .insert({
        company_id: data.companyId,
        lease_id: data.leaseId,
        call_id: data.callId ?? null,
        inspection_id: data.inspectionId ?? null,
        kind: data.kind,
        label: data.label,
        period: data.period ?? null,
        amount: data.amount ?? null,
        storage_path: path,
        size_bytes: bytes.byteLength,
      })
      .select("id")
      .single();
    if (ins.error) {
      await svc.storage.from(BUCKET).remove([path]);
      throw new Error("Archivage impossible, réessayez.");
    }
    // Exemplaire papier signé déposé : l'état des lieux est verrouillé comme une signature à l'écran.
    if (data.kind === "edl_signe" && data.inspectionId) {
      await s
        .from("immo_inspections")
        .update({ signed_on: new Date().toISOString() })
        .eq("id", data.inspectionId)
        .eq("company_id", data.companyId)
        .is("signed_on", null);
    }
    return { id: String(ins.data.id), already: false };
  });

export const listImmoDocuments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: z.string().uuid(), leaseId: z.string().uuid().optional() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    let q = db(context)
      .from("immo_documents")
      .select("id,lease_id,inspection_id,kind,label,period,amount,size_bytes,created_at")
      .eq("company_id", data.companyId)
      .order("created_at", { ascending: false })
      .limit(500);
    if (data.leaseId) q = q.eq("lease_id", data.leaseId);
    const r = await q;
    if (r.error) throw new Error(r.error.message);
    return (r.data ?? []) as {
      id: string;
      lease_id: string;
      inspection_id: string | null;
      kind: string;
      label: string;
      period: string | null;
      amount: number | null;
      size_bytes: number;
      created_at: string;
    }[];
  });

/** Lien de téléchargement valable 60 secondes. */
export const getImmoDocumentUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: z.string().uuid(), id: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const r = await db(context)
      .from("immo_documents")
      .select("storage_path")
      .eq("id", data.id)
      .eq("company_id", data.companyId)
      .maybeSingle();
    if (!r.data) throw new Error("Document introuvable.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const signed = await (supabaseAdmin as unknown as SupabaseClient).storage
      .from(BUCKET)
      .createSignedUrl(String(r.data.storage_path), 60);
    if (signed.error || !signed.data) throw new Error("Lien indisponible, réessayez.");
    return { url: signed.data.signedUrl };
  });

/** Bon de visite signé (avec sa signature) pour en faire un PDF côté agence. */
export const getVisitSlipFull = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: z.string().uuid(), id: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const r = await db(context)
      .from("immo_visit_slips")
      .select(
        "visited_at,visitor_name,visitor_phone,visitor_email,property_label,signature_png,feedback_interest,feedback_positive,feedback_negative,feedback_price,negotiator_id",
      )
      .eq("id", data.id)
      .eq("company_id", data.companyId)
      .maybeSingle();
    if (!r.data) throw new Error("Bon de visite introuvable.");
    return r.data as Record<string, string | number | null>;
  });
