// Tâche planifiée Netlify : chaque jour à 7 h UTC (8 h à Paris en hiver, 9 h en été), résumé du matin
// des artisanes qui l'ont activé dans Paramètres. Nécessite CRON_SECRET, RESEND_API_KEY et EMAIL_FROM.
export default async () => {
  const base = process.env["URL"], secret = process.env["CRON_SECRET"];
  if (!base || !secret) return new Response("CRON_SECRET ou URL manquant", { status: 500 });
  const r = await fetch(`${base}/api/cron-artisan-summary`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
  return new Response(`${r.status} ${await r.text()}`);
};
export const config = { schedule: "0 7 * * *" };
