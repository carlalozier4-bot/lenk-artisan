// Tâche planifiée Netlify : 4 fois par jour (matin, midi, après-midi, soir ; 8 h, 12 h, 16 h et 20 h à Paris en hiver, une heure plus tard en été), relit le statut des factures électroniques en cours chez la plateforme agréée.
// Nécessite la variable CRON_SECRET (identique côté application).
export default async () => {
  const base = process.env["URL"], secret = process.env["CRON_SECRET"];
  if (!base || !secret) return new Response("CRON_SECRET ou URL manquant", { status: 500 });
  const r = await fetch(`${base}/api/cron-einvoice-status`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
  return new Response(`${r.status} ${await r.text()}`);
};
export const config = { schedule: "0 7,11,15,19 * * *" };
