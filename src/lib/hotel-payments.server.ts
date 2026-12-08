import type { HotelDb } from "./hotel-persist";
import { DEFAULT_RULES, STATE_LABEL, guestAccess, paymentPlan, reminderDue, shouldAutoCancel, type PayState, type PaymentRules, type Plan } from "./hotel-payments";
import { sendEmail } from "./email.server";
import { reminderNeeded, taxLines, taxState, type FilingStatus, type Periodicity } from "./hotel-tax";

const eur = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const frDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const parisToday = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());

export type PaymentSettings = PaymentRules & { auto_reminders: boolean; auto_cancel: boolean; payment_instructions: string; payment_link: string };
export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = { ...DEFAULT_RULES, auto_reminders: true, auto_cancel: false, payment_instructions: "", payment_link: "" };

export type BoardRow = {
  id: string; company_id: string; ref: string; guest_name: string; guest_email: string; unit_name: string; unit_id: string;
  arrival: string; departure: string; status: string; guest_token: string;
  reminder_count: number; last_reminder_on: string | null; online: boolean;
  plan: Plan; label: string;
};

type Raw = Record<string, unknown>;
/** Séjours à suivre et leur état de paiement. companyId absent = tous les établissements (tâche planifiée). */
export async function loadBoard(db: HotelDb, companyId: string | null, today = parisToday()) {
  const q = db.from("hotel_bookings").select("id,company_id,ref,guest_name,guest_id,unit_id,channel_id,arrival,departure,status,total_ttc,deposit_paid,created_at,guest_token,reminder_count,last_reminder_on,needs_completion,online_request")
    .in("status", ["Option", "Confirmée", "En cours"]).gte("departure", addDay(today, -30));
  const bookings = ((companyId ? await q.eq("company_id", companyId) : await q.limit(20000)).data ?? []) as Raw[];
  if (!bookings.length) return { rows: [] as BoardRow[], settings: new Map<string, PaymentSettings>() };
  const ids = [...new Set(bookings.map((b) => String(b["company_id"])))];
  const [sets, pays, chans, units, guests] = await Promise.all([
    db.from("hotel_payment_settings").select("*").in("company_id", ids),
    db.from("hotel_payments").select("booking_id,amount").in("company_id", ids),
    db.from("hotel_channels").select("id,collects_payment").in("company_id", ids),
    db.from("hotel_units").select("id,name").in("company_id", ids),
    db.from("hotel_guests").select("id,email").in("company_id", ids),
  ]);
  const settings = new Map<string, PaymentSettings>();
  for (const s of (sets.data ?? []) as Raw[]) settings.set(String(s["company_id"]), { ...DEFAULT_PAYMENT_SETTINGS, ...(s as Partial<PaymentSettings>) });
  const paid = new Map<string, number>();
  for (const p of (pays.data ?? []) as Raw[]) paid.set(String(p["booking_id"]), (paid.get(String(p["booking_id"])) ?? 0) + Number(p["amount"]));
  const platform = new Set(((chans.data ?? []) as Raw[]).filter((c) => c["collects_payment"] === true).map((c) => String(c["id"])));
  const unitName = new Map(((units.data ?? []) as Raw[]).map((u) => [String(u["id"]), String(u["name"])]));
  const email = new Map(((guests.data ?? []) as Raw[]).map((g) => [String(g["id"]), String(g["email"] ?? "")]));
  const rows: BoardRow[] = bookings.map((b) => {
    const cid = String(b["company_id"]), st = settings.get(cid) ?? DEFAULT_PAYMENT_SETTINGS;
    // Les séjours importés d'un calendrier sans montant ne sont pas des impayés : ils attendent d'être complétés.
    const plan = paymentPlan({ status: String(b["status"]), total_ttc: Number(b["total_ttc"]), paid: Math.max(paid.get(String(b["id"])) ?? 0, Number(b["deposit_paid"] ?? 0)), arrival: String(b["arrival"]), created_on: String(b["created_at"]).slice(0, 10), platform_paid: platform.has(String(b["channel_id"] ?? "")) }, st, today);
    return { id: String(b["id"]), company_id: cid, ref: String(b["ref"]), guest_name: String(b["guest_name"]), guest_email: email.get(String(b["guest_id"] ?? "")) ?? "", unit_name: unitName.get(String(b["unit_id"])) ?? "", unit_id: String(b["unit_id"]),
      arrival: String(b["arrival"]), departure: String(b["departure"]), status: String(b["status"]), guest_token: String(b["guest_token"]), reminder_count: Number(b["reminder_count"] ?? 0), last_reminder_on: (b["last_reminder_on"] as string | null) ?? null, online: b["online_request"] === true, plan, label: STATE_LABEL[plan.state] };
  }).filter((r) => !(bookings.find((b) => b["id"] === r.id)?.["needs_completion"] === true && r.plan.total === 0));
  return { rows, settings };
}
function addDay(iso: string, n: number) { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

export const stayUrl = (origin: string, token: string) => `${origin}/sejour?t=${token}`;

/** Recalcule le montant reçu et le statut de paiement d'une réservation à partir du journal des paiements. */
export async function syncBookingPayment(db: HotelDb, companyId: string, bookingId: string) {
  const [b, p] = await Promise.all([
    db.from("hotel_bookings").select("id,status,total_ttc").eq("id", bookingId).eq("company_id", companyId).maybeSingle(),
    db.from("hotel_payments").select("amount").eq("booking_id", bookingId).eq("company_id", companyId),
  ]);
  const bk = b.data as { status: string; total_ttc: number } | null;
  if (!bk) throw new Error("Réservation introuvable.");
  const sum = Math.round(((p.data ?? []) as Raw[]).reduce((a, x) => a + Number(x["amount"]), 0) * 100) / 100;
  const total = Number(bk.total_ttc);
  const payment_status = sum <= 0 ? "En attente" : sum + 0.005 >= total && total > 0 ? "Payée" : "Acompte reçu";
  const patch: Record<string, unknown> = { deposit_paid: sum, payment_status };
  if (bk.status === "Option" && sum > 0) patch["status"] = "Confirmée";
  const u = await db.from("hotel_bookings").update(patch).eq("id", bookingId).eq("company_id", companyId);
  if (u.error) throw new Error("Paiement non reporté sur la réservation.");
  return { paid: sum, payment_status };
}

/** Courriel de relance courtois au voyageur. */
export async function emailReminder(r: BoardRow, establishment: string, origin: string, replyTo?: string) {
  if (!r.guest_email) throw new Error("Ce voyageur n'a pas d'e-mail dans sa fiche.");
  const url = stayUrl(origin, r.guest_token);
  const late = r.plan.state === "acompte_en_retard" || r.plan.state === "solde_en_retard";
  const what = r.plan.state.startsWith("acompte") ? "l'acompte" : "le solde";
  const text = `Bonjour ${r.guest_name},\n\n${late ? `Nous n'avons pas encore reçu ${what} de votre séjour` : `Un petit rappel : ${what} de votre séjour est à régler`} du ${frDate(r.arrival)} au ${frDate(r.departure)} (${r.unit_name}).\n\nMontant à régler : ${eur(r.plan.payNow)}\nÀ régler avant le ${frDate(r.plan.state.startsWith("acompte") ? r.plan.depositDue : r.plan.balanceDue)}\n\nVous retrouverez les moyens de paiement et, une fois le séjour réglé, toutes les informations d'arrivée sur votre page personnelle :\n${url}\n\nSi vous avez déjà payé, merci de ne pas tenir compte de ce message.\n\n${establishment}`;
  await sendEmail({ to: r.guest_email, subject: `${establishment} · ${late ? "Paiement en attente" : "Rappel de paiement"} de votre séjour du ${frDate(r.arrival)}`, text, fromName: establishment, ...(replyTo ? { replyTo } : {}) });
}

/** Tâche quotidienne : relances automatiques et libération des séjours impayés (si l'établissement l'a demandé). */
export async function runPaymentRoutine(db: HotelDb, origin: string) {
  const today = parisToday();
  const { rows, settings } = await loadBoard(db, null, today);
  let sent = 0, cancelled = 0, failed = 0;
  const names = new Map<string, { name: string; email: string }>();
  for (const r of rows) {
    const st = settings.get(r.company_id) ?? DEFAULT_PAYMENT_SETTINGS;
    // Une demande en ligne impayée libère toujours ses dates après la tolérance : sinon un voyageur pourrait bloquer le calendrier sans payer.
    if ((st.auto_cancel || r.online) && shouldAutoCancel(r.plan, st)) {
      const u = await db.from("hotel_bookings").update({ status: "Annulée", notes: `Annulée automatiquement le ${today} : paiement non reçu.` }).eq("id", r.id).eq("company_id", r.company_id).in("status", ["Option", "Confirmée"]);
      if (!u.error) cancelled++;
      continue;
    }
    if (!st.auto_reminders || !reminderDue(r.plan, today, r.reminder_count, r.last_reminder_on) || !r.guest_email) continue;
    if (!names.has(r.company_id)) {
      const c = await db.from("companies").select("name,email,reply_to_email").eq("id", r.company_id).maybeSingle();
      const hs = await db.from("hotel_settings").select("establishment_name").eq("company_id", r.company_id).maybeSingle();
      names.set(r.company_id, { name: (hs.data?.establishment_name as string) || (c.data?.name as string) || "Votre hébergeur", email: (c.data?.reply_to_email as string) || (c.data?.email as string) || "" });
    }
    const n = names.get(r.company_id)!;
    try { await emailReminder(r, n.name, origin, n.email || undefined); await db.from("hotel_bookings").update({ reminder_count: r.reminder_count + 1, last_reminder_on: today }).eq("id", r.id); sent++; } catch { failed++; }
  }
  return { checked: rows.length, sent, cancelled, failed };
}

export { guestAccess };
export type { PayState };

/** Rappels de reversement de la taxe de séjour : un e-mail par semaine au plus, dans les 10 jours avant l'échéance et après. */
export async function runTaxReminders(db: HotelDb, origin: string) {
  const today = parisToday(), year = Number(today.slice(0, 4));
  const [sets, hs] = await Promise.all([db.from("hotel_tax_settings").select("*"), db.from("hotel_settings").select("company_id,establishment_name")]);
  const cfg = new Map<string, Raw>(((sets.data ?? []) as Raw[]).map((x) => [String(x["company_id"]), x]));
  let sent = 0;
  for (const h of (hs.data ?? []) as Raw[]) {
    const cid = String(h["company_id"]), c = cfg.get(cid), periodicity = ((c?.["periodicity"] as Periodicity | undefined) ?? "trimestrielle"), days = Number(c?.["deadline_days"] ?? 30);
    if (c && c["reminders"] === false) continue;
    const [bk, fl, co] = await Promise.all([
      db.from("hotel_bookings").select("id,unit_id,arrival,departure,status,tourist_tax,tourist_tax_collected_by_channel").eq("company_id", cid).gte("departure", `${year - 1}-01-01`).not("status", "in", '("Annulée","No-show")'),
      db.from("hotel_tax_filings").select("period_start,status").eq("company_id", cid),
      db.from("companies").select("name,email,reply_to_email").eq("id", cid).maybeSingle(),
    ]);
    const to = ((co.data?.["reply_to_email"] as string) || (co.data?.["email"] as string) || "");
    if (!to) continue;
    const filings = new Map(((fl.data ?? []) as Raw[]).map((f) => [String(f["period_start"]), f["status"] as FilingStatus]));
    const items = ((bk.data ?? []) as Raw[]).map((b) => ({ id: String(b["id"]), unit_id: String(b["unit_id"]), arrival: String(b["arrival"]), departure: String(b["departure"]), status: String(b["status"]), tourist_tax: Number(b["tourist_tax"] ?? 0), tourist_tax_collected_by_channel: b["tourist_tax_collected_by_channel"] === true, nights_amount: 0, total_ttc: 0, commission: 0, net_amount: 0 }));
    const lines = [...taxLines(items as never, periodicity, year - 1, days), ...taxLines(items as never, periodicity, year, days)];
    const due = lines.filter((l) => { const st = taxState(l, filings.has(l.start) ? { status: filings.get(l.start)! } : undefined, today); return l.direct > 0 && reminderNeeded(st, l.due, today, (c?.["last_reminder_on"] as string | null) ?? null); });
    if (!due.length) continue;
    const est = (h["establishment_name"] as string) || (co.data?.["name"] as string) || "Votre établissement";
    const total = due.reduce((a, l) => a + l.direct, 0);
    try {
      await sendEmail({ to, subject: `${est} · taxe de séjour à reverser (${eur(total)})`, text: `Bonjour,\n\nVous avez perçu de la taxe de séjour pour la commune. Il reste à déclarer et reverser :\n${due.map((l) => `- ${l.label} : ${eur(l.direct)}, avant le ${frDate(l.due)}`).join("\n")}\n\nDéclarez-la sur le portail de votre commune, puis marquez la période comme reversée dans LENK OS (menu « Taxe de séjour »).\n${origin}/taxe-sejour\n\nCette taxe n'est pas un revenu : mettez-la de côté.` });
      await db.from("hotel_tax_settings").upsert({ company_id: cid, last_reminder_on: today }, { onConflict: "company_id" });
      sent++;
    } catch { /* envoi d'e-mail non configuré */ }
  }
  return { sent };
}
