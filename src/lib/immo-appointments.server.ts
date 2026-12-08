import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail, siteOrigin } from "./email.server";

type Appt = {
  id: string;
  company_id: string;
  starts_at: string;
  kind: string;
  place: string | null;
  parties: string | null;
  client_email: string;
  confirm_token: string;
  status: string;
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
const parisDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });

/** E-mail au client : à la création du rendez-vous (« new ») ou la veille (« reminder »), avec lien de confirmation. */
export async function sendAppointmentMail(
  db: SupabaseClient,
  a: Appt,
  mode: "new" | "reminder",
): Promise<boolean> {
  if (!a.client_email || !a.client_email.includes("@")) return false;
  const co = await db.from("companies").select("name,email,phone").eq("id", a.company_id).single();
  const name = String(co.data?.["name"] ?? "Votre agence");
  const link = `${siteOrigin()}/rdv?t=${a.confirm_token}`;
  const lines = [
    mode === "new"
      ? "Bonjour,\n\nVotre rendez-vous est enregistré :"
      : "Bonjour,\n\nRappel : vous avez rendez-vous demain.",
    "",
    `• ${a.kind}`,
    `• ${when(a.starts_at)}`,
    ...(a.place ? [`• Lieu : ${a.place}`] : []),
    "",
    `Merci de confirmer votre présence (ou d'annuler) ici : ${link}`,
    "",
    `Cordialement,\n${name}${co.data?.["phone"] ? ` · ${String(co.data["phone"])}` : ""}`,
  ];
  const html = `<p>${mode === "new" ? "Bonjour,<br><br>Votre rendez-vous est enregistré :" : "Bonjour,<br><br>Rappel : vous avez rendez-vous demain."}</p><ul><li><strong>${a.kind}</strong></li><li>${when(a.starts_at)}</li>${a.place ? `<li>Lieu : ${a.place}</li>` : ""}</ul><p><a href="${link}" style="background:#1e3a8a;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">Confirmer ou annuler mon rendez-vous</a></p><p>Cordialement,<br>${name}</p>`;
  await sendEmail({
    to: a.client_email,
    subject:
      mode === "new"
        ? `Votre rendez-vous du ${when(a.starts_at)}`
        : `Rappel : rendez-vous demain, merci de confirmer`,
    text: lines.join("\n"),
    html,
    fromName: name,
    ...(co.data?.["email"] ? { replyTo: String(co.data["email"]) } : {}),
  });
  await db
    .from("immo_appointments")
    .update(
      mode === "new"
        ? { confirmation_sent_at: new Date().toISOString() }
        : { reminder_sent_at: new Date().toISOString() },
    )
    .eq("id", a.id);
  return true;
}

/** Tous les matins : rappel la veille à chaque client dont le rendez-vous est demain (une seule fois). */
export async function sendAppointmentReminders(db: SupabaseClient, today: string): Promise<number> {
  const now = Date.now();
  const r = await db
    .from("immo_appointments")
    .select("id,company_id,starts_at,kind,place,parties,client_email,confirm_token,status")
    .neq("client_email", "")
    .is("reminder_sent_at", null)
    .in("status", ["À confirmer", "Confirmé"])
    .gte("starts_at", new Date(now).toISOString())
    .lte("starts_at", new Date(now + 50 * 3600_000).toISOString())
    .limit(2000);
  if (r.error || !r.data?.length) return 0;
  const tomorrow = parisDay(new Date(new Date(`${today}T12:00:00Z`).getTime() + 86400000));
  let sent = 0;
  for (const a of r.data as Appt[]) {
    if (parisDay(new Date(a.starts_at)) !== tomorrow) continue;
    try {
      if (await sendAppointmentMail(db, a, "reminder")) sent++;
    } catch {
      /* un e-mail refusé ne bloque pas les autres */
    }
  }
  return sent;
}

/** Envoi immédiat de la confirmation à la création d'un rendez-vous (sans jamais faire échouer l'enregistrement). */
export async function notifyNewAppointment(db: SupabaseClient, id: string): Promise<void> {
  try {
    const full = await db
      .from("immo_appointments")
      .select("id,company_id,starts_at,kind,place,parties,client_email,confirm_token,status")
      .eq("id", id)
      .single();
    if (full.data && String(full.data["client_email"] ?? "").includes("@"))
      await sendAppointmentMail(db, full.data as Appt, "new");
  } catch {
    /* le rendez-vous reste enregistré même si l'e-mail est refusé */
  }
}
