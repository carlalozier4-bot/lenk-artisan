import type { AutoDb } from "./auto-persist";
import { sendEmail } from "./email.server";

export type MailAppt = {
  id: string;
  company_id: string;
  workshop: string;
  starts_at: string;
  service: string;
  vehicle_label: string;
  client_name: string;
  client_email: string;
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
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

export type MailMode = "confirm" | "moved" | "reminder";

/** E-mail au client de l'atelier : confirmation à la prise de rendez-vous, changement d'horaire, rappel la veille. */
export async function sendGarageAppointmentMail(
  db: AutoDb,
  a: MailAppt,
  mode: MailMode,
): Promise<boolean> {
  if (!a.client_email || !a.client_email.includes("@")) return false;
  const co = (
    await db
      .from("companies")
      .select("name,email,phone,address")
      .eq("id", a.company_id)
      .maybeSingle()
  ).data as { name?: string; email?: string; phone?: string; address?: string } | null;
  const name = String(co?.name ?? "Votre garage").trim();
  const intro =
    mode === "confirm"
      ? "Votre rendez-vous à l'atelier est confirmé :"
      : mode === "moved"
        ? "Votre rendez-vous à l'atelier a été modifié. Nouvel horaire :"
        : "Petit rappel : vous avez rendez-vous à l'atelier demain.";
  const items = [
    `${a.workshop}${a.service ? ` : ${a.service}` : ""}`,
    when(a.starts_at),
    ...(a.vehicle_label ? [`Véhicule : ${a.vehicle_label}`] : []),
    ...(co?.address ? [`Adresse : ${co.address}`] : []),
  ];
  const outro = "Un empêchement ? Répondez simplement à cet e-mail ou appelez-nous.";
  const sign = `${name}${co?.phone ? ` · ${co.phone}` : ""}`;
  await sendEmail({
    to: a.client_email,
    subject:
      mode === "reminder"
        ? `Rappel : rendez-vous demain, ${when(a.starts_at)}`
        : mode === "moved"
          ? `Rendez-vous modifié : ${when(a.starts_at)}`
          : `Rendez-vous confirmé : ${when(a.starts_at)}`,
    text: [
      `Bonjour ${a.client_name},`,
      "",
      intro,
      "",
      ...items.map((i) => `• ${i}`),
      "",
      outro,
      "",
      sign,
    ].join("\n"),
    html: `<p>Bonjour ${esc(a.client_name)},</p><p>${esc(intro)}</p><ul>${items
      .map((i) => `<li>${esc(i)}</li>`)
      .join("")}</ul><p>${esc(outro)}</p><p>${esc(sign)}</p>`,
    fromName: name,
    ...(co?.email ? { replyTo: co.email } : {}),
  });
  await db
    .from("auto_appointments")
    .update(
      mode === "reminder"
        ? { reminder_sent_at: new Date().toISOString() }
        : { confirmation_sent_at: new Date().toISOString() },
    )
    .eq("id", a.id);
  return true;
}
