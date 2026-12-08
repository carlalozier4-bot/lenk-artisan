// Fonction « background » Netlify (jusqu'à 15 min) : met à jour le journal une catégorie à la fois, chaque appel restant sous le délai de l'hébergeur.
// Déclenchée chaque matin par trade-news.mts. Nécessite CRON_SECRET et ANTHROPIC_API_KEY.
export default async () => {
  const base = process.env["URL"], secret = process.env["CRON_SECRET"];
  if (!base || !secret) { console.error("CRON_SECRET ou URL manquant"); return; }
  for (let cat = 0; cat < 7; cat++) {
    try {
      const r = await fetch(`${base}/api/cron-trade-news?cat=${cat}`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
      console.log(`catégorie ${cat}: ${r.status} ${(await r.text()).slice(0, 200)}`);
    } catch (e) { console.error(`catégorie ${cat}:`, e); }
  }
};
