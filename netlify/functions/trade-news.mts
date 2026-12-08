// Tâche planifiée Netlify : chaque jour à 5 h UTC (6 h ou 7 h à Paris), lance la mise à jour du journal en arrière-plan
// (une fonction planifiée est limitée à quelques secondes ; le travail est fait par trade-news-background).
export default async () => {
  const base = process.env["URL"];
  if (!base) return new Response("URL manquante", { status: 500 });
  const r = await fetch(`${base}/.netlify/functions/trade-news-background`, { method: "POST" });
  return new Response(`${r.status}`);
};
export const config = { schedule: "0 5 * * *" };
