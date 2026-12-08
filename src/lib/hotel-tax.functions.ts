import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { HotelDb } from "./hotel-persist";
import { PERIODICITIES, type FilingStatus, type Periodicity } from "./hotel-tax";

const db = (c: { supabase: unknown }) => c.supabase as HotelDb;
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export type TaxSettings = { commune: string; portal_url: string; periodicity: Periodicity; deadline_days: number; reminders: boolean };
const DEFAULTS: TaxSettings = { commune: "", portal_url: "", periodicity: "trimestrielle", deadline_days: 30, reminders: true };
export type Filing = { period_start: string; period_end: string; amount: number; status: FilingStatus; declared_on: string | null; paid_on: string | null; reference: string };

/** Réglages du reversement et suivi des déclarations déjà faites. */
export const getTaxSetup = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const s = db(context);
    const [a, f] = await Promise.all([
      s.from("hotel_tax_settings").select("commune,portal_url,periodicity,deadline_days,reminders").eq("company_id", data.companyId).maybeSingle(),
      s.from("hotel_tax_filings").select("period_start,period_end,amount,status,declared_on,paid_on,reference").eq("company_id", data.companyId).order("period_start"),
    ]);
    return { settings: { ...DEFAULTS, ...((a.data as Partial<TaxSettings> | null) ?? {}) } as TaxSettings, filings: ((f.data ?? []) as Filing[]).map((x) => ({ ...x, amount: Number(x.amount) })) };
  });

export const saveTaxSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), commune: z.string().trim().max(200), portal_url: z.string().trim().max(500).refine((u) => u === "" || /^https:\/\/[^\s]+$/.test(u), "Le portail doit commencer par https://"), periodicity: z.enum(PERIODICITIES), deadline_days: z.number().int().min(0).max(120), reminders: z.boolean() }).parse(v))
  .handler(async ({ data, context }) => {
    const { companyId, ...values } = data;
    const r = await db(context).from("hotel_tax_settings").upsert({ company_id: companyId, ...values, updated_at: new Date().toISOString() });
    if (r.error) throw new Error("Réglages non enregistrés.");
    return { ok: true };
  });

/** Enregistre la déclaration ou le reversement d'une période (le montant est figé au moment de l'enregistrement). */
export const saveTaxFiling = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), period_start: iso, period_end: iso, amount: z.number().min(0).max(10_000_000), status: z.enum(["À déclarer", "Déclarée", "Reversée"]), declared_on: iso.nullable(), paid_on: iso.nullable(), reference: z.string().trim().max(120).default("") }).parse(v))
  .handler(async ({ data, context }) => {
    if (data.status === "Reversée" && !data.paid_on) throw new Error("Indiquez la date de reversement.");
    const { companyId, ...values } = data;
    const r = await db(context).from("hotel_tax_filings").upsert({ ...values, company_id: companyId, updated_at: new Date().toISOString() }, { onConflict: "company_id,period_start" });
    if (r.error) throw new Error("Déclaration non enregistrée.");
    return { ok: true };
  });
