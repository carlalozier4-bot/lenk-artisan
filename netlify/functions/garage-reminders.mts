// Tâche planifiée Netlify : toutes les heures, rappel par e-mail aux clients de l'atelier dont le rendez-vous a lieu dans les 24 h
// (une seule fois par rendez-vous). Le SMS 24 h avant viendra s'ajouter ici. Nécessite CRON_SECRET, RESEND_API_KEY et EMAIL_FROM.
export default async () => {
  const base = process.env["URL"], secret = process.env["CRON_SECRET"];
  if (!base || !secret) return new Response("CRON_SECRET ou URL manquant", { status: 500 });
  const r = await fetch(`${base}/api/cron-garage-reminders`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
  return new Response(`${r.status} ${await r.text()}`);
};
export const config = { schedule: "7 * * * *" };
