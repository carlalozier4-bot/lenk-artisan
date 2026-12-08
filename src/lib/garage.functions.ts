import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { friendlyAutoError, readAutoSettings, type AutoDb } from "./auto-persist";
import { cleanLines, quoteTotals, WORKSHOPS, type QuoteLine, type Workshop } from "./garage";

const db = (context: { supabase: unknown }) => context.supabase as AutoDb;
const must = <T>(r: { data: T; error: { message: string; code?: string } | null }): T => {
  if (r.error) throw new Error(friendlyAutoError(r.error));
  return r.data;
};
const uuid = z.string().uuid();
const optUuid = z.string().uuid().nullable().optional();
const workshop = z.enum(WORKSHOPS as [Workshop, ...Workshop[]]);

export type Appointment = {
  id: string;
  company_id: string;
  ref: string;
  workshop: Workshop;
  client_id: string | null;
  client_name: string;
  client_email: string;
  client_phone: string;
  customer_vehicle_id: string | null;
  vehicle_label: string;
  starts_at: string;
  ends_at: string;
  service: string;
  quote_id: string | null;
  courtesy_car_id: string | null;
  status: string;
  sms_consent: boolean;
  confirmation_sent_at: string | null;
  reminder_sent_at: string | null;
  notes: string;
  created_at: string;
};

export type GarageQuote = {
  id: string;
  ref: string;
  workshop: Workshop;
  client_id: string | null;
  client_name: string;
  customer_vehicle_id: string | null;
  vehicle_label: string;
  mileage: number | null;
  issued_on: string;
  valid_until: string | null;
  status: string;
  lines: QuoteLine[];
  insurer: string;
  claim_ref: string;
  expert: string;
  deductible: number | null;
  total_ht: number;
  total_vat: number;
  total_ttc: number;
  invoice_ref: string;
  invoiced_on: string | null;
  notes: string;
  created_at: string;
};

/** Nom, e-mail, téléphone du client et libellé du véhicule, repris des fiches si non saisis. */
async function fillClient(
  d: AutoDb,
  companyId: string,
  v: { client_id?: string | null | undefined; customer_vehicle_id?: string | null | undefined },
) {
  const out: Record<string, string> = {};
  if (v.client_id) {
    const p = must(
      await d
        .from("auto_parties")
        .select("name,email,phone")
        .eq("company_id", companyId)
        .eq("id", v.client_id)
        .maybeSingle(),
    ) as { name: string; email: string; phone: string } | null;
    if (!p) throw new Error("Client introuvable.");
    out["client_name"] = p.name;
    out["client_email"] = p.email;
    out["client_phone"] = p.phone;
  }
  if (v.customer_vehicle_id) {
    const c = must(
      await d
        .from("auto_customer_vehicles")
        .select("plate,make,model,client_id")
        .eq("company_id", companyId)
        .eq("id", v.customer_vehicle_id)
        .maybeSingle(),
    ) as { plate: string; make: string; model: string; client_id: string | null } | null;
    if (!c) throw new Error("Véhicule client introuvable.");
    out["vehicle_label"] = [c.make, c.model, c.plate].filter(Boolean).join(" ");
  }
  return out;
}

/* ───────────── Rendez-vous ───────────── */

export const listAppointments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: uuid, from: z.string().datetime(), to: z.string().datetime() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const rows = must(
      await db(context)
        .from("auto_appointments")
        .select("*")
        .eq("company_id", data.companyId)
        .lt("starts_at", data.to)
        .gt("ends_at", data.from)
        .order("starts_at"),
    );
    return (rows ?? []) as Appointment[];
  });

const apptSchema = z.object({
  companyId: uuid,
  id: uuid.optional(),
  values: z.object({
    workshop,
    client_id: optUuid,
    client_name: z.string().max(200).default(""),
    client_email: z.string().max(200).default(""),
    client_phone: z.string().max(50).default(""),
    customer_vehicle_id: optUuid,
    vehicle_label: z.string().max(200).default(""),
    starts_at: z.string().datetime(),
    ends_at: z.string().datetime(),
    service: z.string().max(300).default(""),
    quote_id: optUuid,
    courtesy_car_id: optUuid,
    status: z.enum(["Demandé", "Confirmé", "Véhicule déposé", "Terminé", "Annulé", "Absent"]),
    sms_consent: z.boolean().default(false),
    notes: z.string().max(2000).default(""),
  }),
  notify: z.boolean().default(true),
});

/** Crée ou modifie un rendez-vous ; envoie la confirmation (ou le changement d'horaire) au client par e-mail. */
export const saveAppointment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => apptSchema.parse(v))
  .handler(async ({ data, context }) => {
    const d = db(context);
    const v = { ...data.values };
    if (Date.parse(v.ends_at) <= Date.parse(v.starts_at))
      throw new Error("La fin du rendez-vous doit être après le début.");
    const filled = await fillClient(d, data.companyId, v);
    const row = {
      ...v,
      client_id: v.client_id ?? null,
      customer_vehicle_id: v.customer_vehicle_id ?? null,
      quote_id: v.quote_id ?? null,
      courtesy_car_id: v.courtesy_car_id ?? null,
      client_name: v.client_name.trim() || filled["client_name"] || "",
      client_email: (v.client_email.trim() || filled["client_email"] || "").toLowerCase(),
      client_phone: v.client_phone.trim() || filled["client_phone"] || "",
      vehicle_label: v.vehicle_label.trim() || filled["vehicle_label"] || "",
    };
    if (!row.client_name) throw new Error("Indiquez le client.");
    if (row.client_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.client_email))
      throw new Error("Adresse e-mail du client invalide.");
    let before: { starts_at: string } | null = null;
    if (data.id)
      before = must(
        await d
          .from("auto_appointments")
          .select("starts_at")
          .eq("company_id", data.companyId)
          .eq("id", data.id)
          .maybeSingle(),
      ) as { starts_at: string } | null;
    const moved = Boolean(before && Date.parse(before.starts_at) !== Date.parse(row.starts_at));
    const saved = must(
      data.id
        ? await d
            .from("auto_appointments")
            .update({ ...row, ...(moved ? { reminder_sent_at: null } : {}) })
            .eq("company_id", data.companyId)
            .eq("id", data.id)
            .select("*")
            .single()
        : await d
            .from("auto_appointments")
            .insert({ ...row, company_id: data.companyId })
            .select("*")
            .single(),
    ) as Appointment;
    let emailed = false,
      mailError = "";
    const settings = await readAutoSettings(d, data.companyId);
    const live = ["Confirmé", "Demandé"].includes(saved.status);
    if (
      data.notify &&
      settings.reminder_email &&
      live &&
      saved.client_email &&
      (!data.id || moved)
    ) {
      try {
        const { sendGarageAppointmentMail } = await import("./garage-mail.server");
        emailed = await sendGarageAppointmentMail(d, saved, data.id ? "moved" : "confirm");
      } catch (e) {
        mailError = e instanceof Error ? e.message : "E-mail non envoyé";
      }
    }
    return { appointment: saved, emailed, mailError };
  });

export const deleteAppointment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, id: uuid }).parse(v))
  .handler(async ({ data, context }) => {
    must(
      await db(context)
        .from("auto_appointments")
        .delete()
        .eq("company_id", data.companyId)
        .eq("id", data.id),
    );
    return { ok: true };
  });

/* ───────────── Devis ───────────── */

export const listGarageQuotes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: uuid, workshop: workshop.optional() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    let q = db(context).from("auto_garage_quotes").select("*").eq("company_id", data.companyId);
    if (data.workshop) q = q.eq("workshop", data.workshop);
    const rows = must(
      await q.order("issued_on", { ascending: false }).order("created_at", { ascending: false }),
    );
    return (rows ?? []) as GarageQuote[];
  });

const quoteSchema = z.object({
  companyId: uuid,
  id: uuid.optional(),
  values: z.object({
    workshop,
    client_id: optUuid,
    client_name: z.string().max(200).default(""),
    customer_vehicle_id: optUuid,
    vehicle_label: z.string().max(200).default(""),
    mileage: z.number().int().min(0).max(5_000_000).nullable().optional(),
    issued_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    valid_until: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    status: z.enum(["Brouillon", "Envoyé", "Accepté", "Refusé"]),
    lines: z.array(z.unknown()).max(200),
    insurer: z.string().max(200).default(""),
    claim_ref: z.string().max(100).default(""),
    expert: z.string().max(200).default(""),
    deductible: z.number().min(0).max(1_000_000).nullable().optional(),
    notes: z.string().max(3000).default(""),
  }),
});

/** Enregistre un devis : lignes nettoyées et totaux recalculés côté serveur avec la TVA de l'atelier. */
export const saveGarageQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => quoteSchema.parse(v))
  .handler(async ({ data, context }) => {
    const d = db(context);
    const v = data.values;
    const lines = cleanLines(v.lines);
    if (!lines.length) throw new Error("Ajoutez au moins une ligne au devis.");
    const s = await readAutoSettings(d, data.companyId);
    const t = quoteTotals(lines, s.garage_vat_rate);
    const filled = await fillClient(d, data.companyId, v);
    const validUntil =
      v.valid_until ??
      new Date(Date.parse(`${v.issued_on}T12:00:00Z`) + s.quote_validity_days * 86_400_000)
        .toISOString()
        .slice(0, 10);
    const row = {
      workshop: v.workshop,
      client_id: v.client_id ?? null,
      client_name: v.client_name.trim() || filled["client_name"] || "",
      customer_vehicle_id: v.customer_vehicle_id ?? null,
      vehicle_label: v.vehicle_label.trim() || filled["vehicle_label"] || "",
      mileage: v.mileage ?? null,
      issued_on: v.issued_on,
      valid_until: validUntil,
      status: v.status,
      lines,
      insurer: v.insurer,
      claim_ref: v.claim_ref,
      expert: v.expert,
      deductible: v.deductible ?? null,
      notes: v.notes,
      total_ht: t.ht,
      total_vat: t.vat,
      total_ttc: t.ttc,
    };
    if (!row.client_name) throw new Error("Indiquez le client.");
    const saved = must(
      data.id
        ? await d
            .from("auto_garage_quotes")
            .update(row)
            .eq("company_id", data.companyId)
            .eq("id", data.id)
            .select("*")
            .single()
        : await d
            .from("auto_garage_quotes")
            .insert({ ...row, company_id: data.companyId })
            .select("*")
            .single(),
    );
    return saved as GarageQuote;
  });

/** Facture le devis : numéro FA-AAAA-NNN attribué par la base, la facture ne se modifie plus. */
export const invoiceGarageQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, id: uuid }).parse(v))
  .handler(async ({ data, context }) => {
    const saved = must(
      await db(context)
        .from("auto_garage_quotes")
        .update({ status: "Facturé" })
        .eq("company_id", data.companyId)
        .eq("id", data.id)
        .select("*")
        .single(),
    );
    return saved as GarageQuote;
  });

export const deleteGarageQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, id: uuid }).parse(v))
  .handler(async ({ data, context }) => {
    must(
      await db(context)
        .from("auto_garage_quotes")
        .delete()
        .eq("company_id", data.companyId)
        .eq("id", data.id),
    );
    return { ok: true };
  });
