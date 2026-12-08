import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { OPERATING_CATEGORIES } from "./operating-invoices";
export type OperatingInvoice = { id: string; company_id: string; category: string; supplier: string; number: string; invoice_date: string; amount_ht: number; amount_ttc: number; storage_path: string | null; file_name: string; notes: string };
const scope = z.object({ companyId: z.string().uuid() });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide");

export const listOperatingInvoices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => scope.parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const r = await db.from("operating_invoices").select("*").eq("company_id", data.companyId).order("invoice_date", { ascending: false }).limit(2000);
    if (r.error) throw new Error("Factures inaccessibles");
    return ((r.data ?? []) as OperatingInvoice[]).map((x) => ({ ...x, amount_ht: Number(x.amount_ht), amount_ttc: Number(x.amount_ttc) }));
  });

export const saveOperatingInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => scope.extend({
    category: z.enum(OPERATING_CATEGORIES), supplier: z.string().trim().min(1, "Indiquez le fournisseur").max(160), number: z.string().trim().max(60).default(""),
    invoiceDate: day, amountHt: z.number({ invalid_type_error: "Montant HT invalide" }).min(0).max(10_000_000), amountTtc: z.number({ invalid_type_error: "Montant TTC invalide" }).min(0).max(10_000_000),
    storagePath: z.string().max(400).nullable().default(null), fileName: z.string().trim().max(200).default(""), notes: z.string().trim().max(500).default(""),
  }).refine((v) => v.amountTtc >= v.amountHt, { message: "Le TTC ne peut pas être inférieur au HT", path: ["amountTtc"] })
    .refine((v) => !v.storagePath || v.storagePath.startsWith(`${v.companyId}/`), { message: "Fichier invalide", path: ["storagePath"] }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const r = await db.from("operating_invoices").insert({ company_id: data.companyId, category: data.category, supplier: data.supplier, number: data.number, invoice_date: data.invoiceDate, amount_ht: data.amountHt, amount_ttc: data.amountTtc, storage_path: data.storagePath, file_name: data.fileName, notes: data.notes }).select().single();
    if (r.error) throw new Error("Facture non enregistrée : " + r.error.message);
    return r.data as OperatingInvoice;
  });

export const removeOperatingInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => scope.extend({ id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const r = await db.from("operating_invoices").delete().eq("company_id", data.companyId).eq("id", data.id);
    if (r.error) throw new Error("Suppression impossible");
  });
