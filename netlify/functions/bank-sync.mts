// Tâche planifiée Netlify : tous les jours à 7 h et 17 h, heure de Paris (hiver comme été), actualise les mouvements bancaires des entreprises connectées (Powens).
// Netlify planifie en UTC : on déclenche aux deux heures possibles et on ne laisse passer que celle qui tombe à 7 h ou 17 h à Paris.
// Passe avant les alertes du matin (7 h UTC), qui voient ainsi des données fraîches. Nécessite CRON_SECRET.
export default async () => {
  const hour = Number(new Intl.DateTimeFormat("fr-FR", { hour: "numeric", hourCycle: "h23", timeZone: "Europe/Paris" }).format(new Date()));
  if (hour !== 7 && hour !== 17) return new Response(`ignoré (${hour} h à Paris)`);
  const base = process.env["URL"], secret = process.env["CRON_SECRET"];
  if (!base || !secret) return new Response("CRON_SECRET ou URL manquant", { status: 500 });
  const r = await fetch(`${base}/api/cron-bank-sync`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
  return new Response(`${r.status} ${await r.text()}`);
};
export const config = { schedule: "0 5,6,15,16 * * *" };
