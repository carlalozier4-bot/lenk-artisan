import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { HotelDb } from "./hotel-persist";
import { DEFAULT_PAYMENT_SETTINGS, emailReminder, loadBoard, parisToday, stayUrl, syncBookingPayment, type PaymentSettings } from "./hotel-payments.server";
import { guestAccess, isOverdue, isUnpaid } from "./hotel-payments";
import { siteOrigin } from "./team.server";

const db = (c: { supabase: unknown }) => c.supabase as HotelDb;
const METHODS = ["Virement", "Carte", "Chèque", "Espèces", "Chèques-vacances (ANCV)", "Lien de paiement", "Autre"] as const;

/** Tableau des paiements : séjours à suivre, état, montants dus, et règles de l'établissement. */
export const getPaymentsBoard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const s = db(context);
    const { rows, settings } = await loadBoard(s, data.companyId);
    const origin = siteOrigin();
    const list = rows.map((r) => ({ ...r, link: stayUrl(origin, r.guest_token), access: guestAccess(r.plan.state) }));
    const visible = list.filter((r) => r.plan.state !== "inactive");
    const sum = (f: (r: (typeof list)[number]) => boolean) => Math.round(visible.filter(f).reduce((a, r) => a + r.plan.remaining, 0) * 100) / 100;
    return {
      settings: settings.get(data.companyId) ?? DEFAULT_PAYMENT_SETTINGS,
      rows: visible.sort((a, b) => a.arrival.localeCompare(b.arrival)),
      totals: { toCollect: sum((r) => r.plan.state !== "plateforme"), overdue: sum((r) => isOverdue(r.plan.state)), overdueCount: visible.filter((r) => isOverdue(r.plan.state)).length, unpaidCount: visible.filter((r) => isUnpaid(r.plan.state)).length },
    };
  });

export const getPaymentHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), bookingId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const r = await db(context).from("hotel_payments").select("id,amount,paid_on,method,note").eq("company_id", data.companyId).eq("booking_id", data.bookingId).order("paid_on");
    return (r.data ?? []) as Array<{ id: string; amount: number; paid_on: string; method: string; note: string }>;
  });

export const recordPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), bookingId: z.string().uuid(), amount: z.number().positive().max(1_000_000), paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), method: z.enum(METHODS), note: z.string().max(300).default("") }).parse(v))
  .handler(async ({ data, context }) => {
    const s = db(context);
    const ins = await s.from("hotel_payments").insert({ company_id: data.companyId, booking_id: data.bookingId, amount: data.amount, paid_on: data.paidOn, method: data.method, note: data.note });
    if (ins.error) throw new Error("Paiement non enregistré.");
    return syncBookingPayment(s, data.companyId, data.bookingId);
  });

export const deletePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), bookingId: z.string().uuid(), paymentId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const s = db(context);
    const del = await s.from("hotel_payments").delete().eq("id", data.paymentId).eq("company_id", data.companyId).eq("booking_id", data.bookingId);
    if (del.error) throw new Error("Paiement non supprimé.");
    return syncBookingPayment(s, data.companyId, data.bookingId);
  });

const settingsSchema = z.object({
  deposit_percent: z.number().int().min(0).max(100), deposit_due_days: z.number().int().min(0).max(30), balance_days_before: z.number().int().min(0).max(90), grace_days: z.number().int().min(0).max(30),
  auto_reminders: z.boolean(), auto_cancel: z.boolean(), payment_instructions: z.string().max(2000), payment_link: z.string().max(500).refine((v) => v === "" || /^https:\/\/[^\s]+$/.test(v), "Le lien de paiement doit commencer par https://"),
});
export const savePaymentSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), values: settingsSchema }).parse(v))
  .handler(async ({ data, context }) => {
    const r = await db(context).from("hotel_payment_settings").upsert({ company_id: data.companyId, ...data.values, updated_at: new Date().toISOString() }).select("*").single();
    if (r.error) throw new Error("Règles non enregistrées.");
    return r.data as PaymentSettings;
  });

export const sendPaymentReminder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), bookingId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const s = db(context);
    const { rows } = await loadBoard(s, data.companyId);
    const row = rows.find((r) => r.id === data.bookingId);
    if (!row) throw new Error("Réservation introuvable.");
    if (!isUnpaid(row.plan.state)) throw new Error("Rien à relancer : cette réservation n'a pas de paiement en attente.");
    const [c, hs] = await Promise.all([s.from("companies").select("name,email,reply_to_email").eq("id", data.companyId).maybeSingle(), s.from("hotel_settings").select("establishment_name").eq("company_id", data.companyId).maybeSingle()]);
    const name = (hs.data?.establishment_name as string) || (c.data?.name as string) || "Votre hébergeur";
    await emailReminder(row, name, siteOrigin(), ((c.data?.reply_to_email as string) || (c.data?.email as string) || undefined));
    await s.from("hotel_bookings").update({ reminder_count: row.reminder_count + 1, last_reminder_on: parisToday() }).eq("id", row.id).eq("company_id", data.companyId);
    return { ok: true };
  });

/** Page publique « Mon séjour » (lien secret) : ce que le voyageur voit dépend de l'état du paiement. */
export const getGuestStay = createServerFn({ method: "GET" })
  .inputValidator((v: unknown) => z.object({ token: z.string().regex(/^[0-9a-f]{48}$/) }).parse(v))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const s = supabaseAdmin as unknown as HotelDb;
    const b = await s.from("hotel_bookings").select("id,company_id,unit_id,guest_id,guest_name,adults,children,arrival,departure,nights,status,total_ttc,security_deposit,ref,expected_arrival").eq("guest_token", data.token).maybeSingle();
    const bk = b.data as { id: string; company_id: string; unit_id: string; guest_id: string | null; expected_arrival: string; guest_name: string; adults: number; children: number; arrival: string; departure: string; nights: number; status: string; total_ttc: number; security_deposit: number; ref: string } | null;
    if (!bk) return { found: false as const };
    const { rows, settings } = await loadBoard(s, bk.company_id);
    const row = rows.find((r) => r.id === bk.id);
    const [hs, co] = await Promise.all([s.from("hotel_settings").select("establishment_name,checkin_time,checkout_time,house_rules").eq("company_id", bk.company_id).maybeSingle(), s.from("companies").select("name,phone,email,reply_to_email").eq("id", bk.company_id).maybeSingle()]);
    const est = (hs.data?.establishment_name as string) || (co.data?.name as string) || "";
    const contact = { phone: (co.data?.phone as string) || "", email: (co.data?.reply_to_email as string) || (co.data?.email as string) || "" };
    if (bk.status === "Annulée" || bk.status === "No-show") return { found: true as const, cancelled: true as const, establishment: est, contact };
    if (!row) return { found: true as const, cancelled: false as const, access: "bloque" as const, establishment: est, contact, ref: bk.ref, guest: bk.guest_name, payNow: 0, dueOn: "", instructions: "", paymentLink: "", overdue: false };
    const st = settings.get(bk.company_id) ?? DEFAULT_PAYMENT_SETTINGS;
    const access = guestAccess(row.plan.state);
    const due = row.plan.state.startsWith("acompte") ? row.plan.depositDue : row.plan.balanceDue;
    const base = { found: true as const, cancelled: false as const, access, establishment: est, contact, ref: bk.ref, guest: bk.guest_name, payNow: row.plan.payNow, dueOn: row.plan.payNow > 0 ? due : "", instructions: row.plan.payNow > 0 ? st.payment_instructions : "", paymentLink: row.plan.payNow > 0 ? st.payment_link : "", overdue: isOverdue(row.plan.state) };
    if (access === "bloque") return base;
    const u = await s.from("hotel_units").select("name,address,arrival_instructions").eq("id", bk.unit_id).maybeSingle();
    const stay = { arrival: bk.arrival, departure: bk.departure, nights: bk.nights, adults: bk.adults, children: bk.children, unit: (u.data?.name as string) || "", total: row.plan.total, paid: row.plan.paid, remaining: row.plan.remaining, checkin: (hs.data?.checkin_time as string) || "", checkout: (hs.data?.checkout_time as string) || "" };
    // Profil voyageur : ses coordonnées modifiables et ses autres séjours dans cet établissement.
    const [g, others] = await Promise.all([
      bk.guest_id ? s.from("hotel_guests").select("name,email,phone,city,country,preferences").eq("id", bk.guest_id).eq("company_id", bk.company_id).maybeSingle() : Promise.resolve({ data: null }),
      bk.guest_id ? s.from("hotel_bookings").select("id,arrival,departure,status,unit_id").eq("company_id", bk.company_id).eq("guest_id", bk.guest_id).neq("id", bk.id).not("status", "in", '("Annulée","No-show")').order("arrival", { ascending: false }).limit(10) : Promise.resolve({ data: [] }),
    ]);
    const gd = (g.data ?? {}) as Record<string, string>;
    const profile = { name: gd["name"] || bk.guest_name, email: gd["email"] ?? "", phone: gd["phone"] ?? "", city: gd["city"] ?? "", country: gd["country"] ?? "", preferences: gd["preferences"] ?? "", expectedArrival: bk.expected_arrival ?? "" };
    const otherStays = ((others.data ?? []) as Array<{ arrival: string; departure: string; status: string }>).map((o) => ({ arrival: o.arrival, departure: o.departure, status: o.status }));
    if (access === "resume") return { ...base, stay, profile, otherStays };
    return { ...base, stay, profile, otherStays, arrivalInfo: { address: (u.data?.address as string) || "", instructions: (u.data?.arrival_instructions as string) || "", houseRules: (hs.data?.house_rules as string) || "", securityDeposit: Number(bk.security_deposit) || 0 } };
  });

/** Le voyageur complète lui-même ses informations (téléphone, ville, préférences, heure d'arrivée prévue). Nom et e-mail restent ceux de la réservation. */
export const saveGuestProfile = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => z.object({ token: z.string().regex(/^[0-9a-f]{48}$/), phone: z.string().trim().max(40), city: z.string().trim().max(100), country: z.string().trim().max(100), preferences: z.string().trim().max(1000), expectedArrival: z.string().trim().max(40) }).parse(v))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const s = supabaseAdmin as unknown as HotelDb;
    const b = await s.from("hotel_bookings").select("id,company_id,guest_id,status").eq("guest_token", data.token).maybeSingle();
    const bk = b.data as { id: string; company_id: string; guest_id: string | null; status: string } | null;
    if (!bk || bk.status === "Annulée" || bk.status === "No-show") throw new Error("Séjour introuvable.");
    const { rows } = await loadBoard(s, bk.company_id);
    const row = rows.find((r) => r.id === bk.id);
    if (row && guestAccess(row.plan.state) === "bloque") throw new Error("Réglez d'abord votre séjour pour compléter votre profil.");
    await s.from("hotel_bookings").update({ expected_arrival: data.expectedArrival }).eq("id", bk.id).eq("company_id", bk.company_id);
    if (bk.guest_id) {
      const u = await s.from("hotel_guests").update({ phone: data.phone, city: data.city, country: data.country, preferences: data.preferences }).eq("id", bk.guest_id).eq("company_id", bk.company_id);
      if (u.error) throw new Error("Profil non enregistré.");
    }
    return { ok: true };
  });
