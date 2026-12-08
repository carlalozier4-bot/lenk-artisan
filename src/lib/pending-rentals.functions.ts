import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type PendingRental = { id: string; company_id: string; supplier: string; number: string; invoice_date: string | null; amount_ht: number; amount_ttc: number; storage_path: string | null; file_name: string; notes: string; created_at: string };
const scope = z.object({ companyId: z.string().uuid() });

export const listPendingRentals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => scope.parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const r = await db.from("pending_rental_invoices").select("*").eq("company_id", data.companyId).order("created_at", { ascending: false }).limit(500);
    if (r.error) throw new Error("Factures à classer inaccessibles");
    return ((r.data ?? []) as PendingRental[]).map((x) => ({ ...x, amount_ht: Number(x.amount_ht), amount_ttc: Number(x.amount_ttc) }));
  });

/** Range la facture dans la fiche choisie (véhicule, engin ou matériel) puis la retire de la liste « À classer ». */
export const assignPendingRental = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => scope.extend({ id: z.string().uuid(), table: z.enum(["vehicles", "equipment"]), itemId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const p = await db.from("pending_rental_invoices").select("*").eq("company_id", data.companyId).eq("id", data.id).maybeSingle();
    const pending = p.data as PendingRental | null;
    if (!pending) throw new Error("Facture introuvable (déjà classée ?).");
    if (!pending.storage_path) throw new Error("Cette facture n'a pas de fichier joint : ajoutez-la directement depuis la fiche.");
    const f = await db.from(data.table).select("id,details").eq("company_id", data.companyId).eq("id", data.itemId).maybeSingle();
    const item = f.data as { id: string; details: Record<string, unknown> | null } | null;
    if (!item) throw new Error("Fiche introuvable.");
    const details = item.details && typeof item.details === "object" ? item.details : {};
    let list: unknown[] = [];
    try { const raw = JSON.parse(String(details["invoices"] ?? "[]")); if (Array.isArray(raw)) list = raw; } catch { list = []; }
    if (list.some((x) => (x as { path?: string }).path === pending.storage_path)) throw new Error("Cette facture est déjà dans la fiche.");
    list.push({ path: pending.storage_path, name: pending.file_name, number: pending.number, date: pending.invoice_date ?? "", amountHt: Number(pending.amount_ht) });
    const up = await db.from(data.table).update({ details: { ...details, invoices: JSON.stringify(list) } }).eq("company_id", data.companyId).eq("id", data.itemId);
    if (up.error) throw new Error("Classement impossible : " + up.error.message);
    const del = await db.from("pending_rental_invoices").delete().eq("company_id", data.companyId).eq("id", data.id);
    if (del.error) throw new Error("Facture classée, mais non retirée de la liste : " + del.error.message);
  });

export const removePendingRental = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => scope.extend({ id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const r = await db.from("pending_rental_invoices").delete().eq("company_id", data.companyId).eq("id", data.id);
    if (r.error) throw new Error("Suppression impossible");
  });
