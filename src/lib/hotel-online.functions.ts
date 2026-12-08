import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { persistHotel, priceBooking, type HotelDb } from "./hotel-persist";
import { stayUrl } from "./hotel-payments.server";
import { siteOrigin } from "./team.server";

/**
 * Réservation en ligne : une page publique par établissement (`/reserver?e=<identifiant>`) pour le site de l'hébergeur.
 * Le voyageur choisit ses dates, voit le prix exact calculé par la grille des saisons, puis envoie une demande :
 * le séjour est bloqué (statut « Option ») et se confirme à la réception de l'acompte. Aucun compte à créer.
 */
const db = (c: { supabase: unknown }) => c.supabase as HotelDb;
const SLUG = /^[0-9a-f]{12}$/;
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const getOnlineSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const s = db(context);
    const found = await s.from("hotel_online_booking").select("enabled,slug,welcome_message").eq("company_id", data.companyId).maybeSingle();
    if (found.data) return found.data as { enabled: boolean; slug: string; welcome_message: string };
    const made = await s.from("hotel_online_booking").insert({ company_id: data.companyId }).select("enabled,slug,welcome_message").single();
    if (made.error) throw new Error("Réglages indisponibles.");
    return made.data as { enabled: boolean; slug: string; welcome_message: string };
  });

export const saveOnlineSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), enabled: z.boolean(), welcome_message: z.string().max(1000) }).parse(v))
  .handler(async ({ data, context }) => {
    const r = await db(context).from("hotel_online_booking").upsert({ company_id: data.companyId, enabled: data.enabled, welcome_message: data.welcome_message, updated_at: new Date().toISOString() });
    if (r.error) throw new Error("Réglages non enregistrés.");
    return { ok: true };
  });

type Admin = HotelDb;
async function admin(): Promise<Admin> { const { supabaseAdmin } = await import("@/integrations/supabase/client.server"); return supabaseAdmin as unknown as Admin; }
async function pageOf(a: Admin, slug: string) {
  const r = await a.from("hotel_online_booking").select("company_id,enabled,welcome_message").eq("slug", slug).maybeSingle();
  const row = r.data as { company_id: string; enabled: boolean; welcome_message: string } | null;
  return row && row.enabled ? row : null;
}

/** Page publique : établissement et hébergements réservables. */
export const getOnlinePage = createServerFn({ method: "GET" })
  .inputValidator((v: unknown) => z.object({ slug: z.string().regex(SLUG) }).parse(v))
  .handler(async ({ data }) => {
    const a = await admin(), p = await pageOf(a, data.slug);
    if (!p) return { available: false as const };
    const [hs, co, units, ps] = await Promise.all([
      a.from("hotel_settings").select("establishment_name,checkin_time,checkout_time,house_rules").eq("company_id", p.company_id).maybeSingle(),
      a.from("companies").select("name").eq("id", p.company_id).maybeSingle(),
      a.from("hotel_units").select("id,name,kind,capacity,base_rate,min_nights").eq("company_id", p.company_id).eq("active", true).order("code"),
      a.from("hotel_payment_settings").select("deposit_percent,balance_days_before").eq("company_id", p.company_id).maybeSingle(),
    ]);
    return {
      available: true as const,
      establishment: (hs.data?.establishment_name as string) || (co.data?.name as string) || "",
      welcome: p.welcome_message,
      checkin: (hs.data?.checkin_time as string) || "", checkout: (hs.data?.checkout_time as string) || "",
      depositPercent: Number(ps.data?.deposit_percent ?? 30),
      units: ((units.data ?? []) as Array<{ id: string; name: string; kind: string; capacity: number; base_rate: number; min_nights: number }>).map((u) => ({ id: u.id, name: u.name, kind: u.kind, capacity: Number(u.capacity), fromPrice: Number(u.base_rate), minNights: Number(u.min_nights) })),
    };
  });

const stayInput = z.object({ slug: z.string().regex(SLUG), unitId: z.string().uuid(), arrival: iso, departure: iso, adults: z.number().int().min(1).max(50), children: z.number().int().min(0).max(50) });

async function quote(a: Admin, companyId: string, d: z.infer<typeof stayInput>) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());
  if (d.arrival < today) throw new Error("La date d'arrivée est passée.");
  if (d.departure <= d.arrival) throw new Error("Le départ doit être après l'arrivée.");
  if ((Date.parse(d.departure) - Date.parse(d.arrival)) / 86_400_000 > 60) throw new Error("Pour un séjour de plus de 60 nuits, contactez l'établissement.");
  const busy = await a.from("hotel_bookings").select("id").eq("company_id", companyId).eq("unit_id", d.unitId).not("status", "in", '("Annulée","No-show")').lt("arrival", d.departure).gt("departure", d.arrival).limit(1);
  if ((busy.data ?? []).length > 0) throw new Error("Ces dates ne sont plus disponibles pour cet hébergement. Essayez d'autres dates.");
  const ch = await a.from("hotel_channels").select("id").eq("company_id", companyId).like("name", "Direct%").maybeSingle();
  const channelId = (ch.data as { id: string } | null)?.id ?? null;
  const { quote: q } = await priceBooking(a, companyId, { unit_id: d.unitId, arrival: d.arrival, departure: d.departure, adults: d.adults, children: d.children, channel_id: channelId } as never);
  if (q.warnings.length) throw new Error(q.warnings.join(" "));
  return { q, channelId };
}

export const quoteOnline = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => stayInput.parse(v))
  .handler(async ({ data }) => {
    const a = await admin(), p = await pageOf(a, data.slug);
    if (!p) throw new Error("La réservation en ligne n'est pas disponible.");
    const { q } = await quote(a, p.company_id, data);
    const ps = await a.from("hotel_payment_settings").select("deposit_percent").eq("company_id", p.company_id).maybeSingle();
    const pct = Number(ps.data?.deposit_percent ?? 30);
    return { nights: q.nights, nightsAmount: q.nights_amount, cleaning: q.cleaning_fee, tax: q.tourist_tax, total: q.total_ttc, deposit: Math.ceil(((q.total_ttc * pct) / 100) * 100 - 1e-9) / 100 };
  });

export const requestOnline = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => stayInput.extend({
    name: z.string().trim().min(2).max(120), email: z.string().trim().email().max(200), phone: z.string().trim().max(40).default(""), message: z.string().trim().max(1000).default(""),
    website: z.string().max(0).default(""), // piège anti-robots : doit rester vide
  }).parse(v))
  .handler(async ({ data }) => {
    const a = await admin(), p = await pageOf(a, data.slug);
    if (!p) throw new Error("La réservation en ligne n'est pas disponible.");
    const since = new Date(Date.now() - 3_600_000).toISOString();
    const recent = await a.from("hotel_bookings").select("id", { count: "exact", head: true }).eq("company_id", p.company_id).eq("online_request", true).gte("created_at", since);
    if ((recent.count ?? 0) >= 20) throw new Error("Trop de demandes en peu de temps. Réessayez dans une heure ou contactez l'établissement.");
    const { channelId } = await quote(a, p.company_id, data);
    const email = data.email.toLowerCase();
    let g = await a.from("hotel_guests").select("id").eq("company_id", p.company_id).eq("email", email).maybeSingle();
    if (!g.data) g = await a.from("hotel_guests").insert({ company_id: p.company_id, name: data.name, email, phone: data.phone, kind: "Particulier" }).select("id").single();
    if (g.error || !g.data) throw new Error("Demande non enregistrée.");
    const booking = await persistHotel(a, p.company_id, "hotel_bookings", undefined, { guest_id: (g.data as { id: string }).id, guest_name: data.name, unit_id: data.unitId, channel_id: channelId, arrival: data.arrival, departure: data.departure, adults: data.adults, children: data.children, status: "Option", notes: `Demande en ligne${data.message ? ` : ${data.message}` : ""}` }).catch((e: unknown) => { throw new Error(/overlap|chevauch|no_overlap/i.test(String((e as Error).message)) ? "Ces dates viennent d'être réservées. Essayez d'autres dates." : (e as Error).message || "Demande non enregistrée."); });
    await a.from("hotel_bookings").update({ online_request: true }).eq("id", booking.id).eq("company_id", p.company_id);
    const row = await a.from("hotel_bookings").select("guest_token,ref").eq("id", booking.id).single();
    const token = (row.data as { guest_token: string; ref: string }).guest_token, ref = (row.data as { ref: string }).ref;
    const url = stayUrl(siteOrigin(), token);
    // E-mails : au voyageur (lien de paiement) et à l'établissement. Un échec d'envoi ne casse pas la demande.
    try {
      const { sendEmail } = await import("./email.server");
      const co = await a.from("companies").select("name,email,reply_to_email").eq("id", p.company_id).maybeSingle();
      const hs = await a.from("hotel_settings").select("establishment_name").eq("company_id", p.company_id).maybeSingle();
      const est = (hs.data?.establishment_name as string) || (co.data?.name as string) || "L'établissement";
      const host = (co.data?.reply_to_email as string) || (co.data?.email as string) || "";
      await sendEmail({ to: email, subject: `${est} · votre demande de séjour ${ref}`, fromName: est, ...(host ? { replyTo: host } : {}), text: `Bonjour ${data.name},\n\nVotre demande du ${data.arrival} au ${data.departure} est enregistrée et les dates sont bloquées pour vous. Elle sera confirmée dès réception de l'acompte.\n\nPour régler et suivre votre séjour : ${url}\n\n${est}` });
      if (host) await sendEmail({ to: host, subject: `Nouvelle demande en ligne ${ref} · ${data.name}`, text: `${data.name} (${email}${data.phone ? `, ${data.phone}` : ""}) demande ${data.arrival} → ${data.departure}, ${data.adults} adulte(s) et ${data.children} enfant(s).\n${data.message ? `Message : ${data.message}\n` : ""}Dates bloquées (statut Option) jusqu'à réception de l'acompte. Voir « Impayés & relances ».` });
    } catch { /* envoi d'e-mail non configuré ou refusé */ }
    return { ref, url };
  });
