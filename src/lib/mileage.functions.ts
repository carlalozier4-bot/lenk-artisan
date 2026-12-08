import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type Trip = { id: string; company_id: string; vehicle_id: string; trip_date: string; driver: string; project_id: string | null; from_place: string; to_place: string; km: number; purpose: string };
const scope = z.object({ companyId: z.string().uuid() });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide");

export const listTrips = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => scope.extend({ year: z.number().int().min(2000).max(2100) }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const r = await db.from("vehicle_trips").select("*").eq("company_id", data.companyId).gte("trip_date", `${data.year}-01-01`).lte("trip_date", `${data.year}-12-31`).order("trip_date", { ascending: false }).order("created_at", { ascending: false }).limit(2000);
    if (r.error) throw new Error("Trajets inaccessibles : " + r.error.message);
    return ((r.data ?? []) as Trip[]).map((t) => ({ ...t, km: Number(t.km) }));
  });

export const saveTrip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => scope.extend({
    id: z.string().uuid().optional(), vehicleId: z.string().uuid("Choisissez un véhicule"), tripDate: day,
    driver: z.string().trim().max(120).default(""), projectId: z.string().uuid().nullable().default(null),
    fromPlace: z.string().trim().max(160).default(""), toPlace: z.string().trim().max(160).default(""),
    km: z.number({ invalid_type_error: "Kilomètres invalides" }).gt(0, "Indiquez les kilomètres parcourus").max(5000, "5 000 km maximum par trajet"),
    purpose: z.string().trim().max(300).default(""),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const values = { company_id: data.companyId, vehicle_id: data.vehicleId, trip_date: data.tripDate, driver: data.driver, project_id: data.projectId, from_place: data.fromPlace, to_place: data.toPlace, km: Math.round(data.km * 10) / 10, purpose: data.purpose };
    const r = data.id ? await db.from("vehicle_trips").update(values).eq("company_id", data.companyId).eq("id", data.id).select().single() : await db.from("vehicle_trips").insert(values).select().single();
    if (r.error) throw new Error("Trajet non enregistré : " + r.error.message);
    return r.data as Trip;
  });

export const removeTrip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => scope.extend({ id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as SupabaseClient;
    const r = await db.from("vehicle_trips").delete().eq("company_id", data.companyId).eq("id", data.id);
    if (r.error) throw new Error("Suppression impossible : " + r.error.message);
  });
