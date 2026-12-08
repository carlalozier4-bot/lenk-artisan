import type { SupabaseClient } from "@supabase/supabase-js";
import { newsPrompt, NEWS_CATEGORIES, NEWS_DOMAINS, parseNews } from "./trade-news";

/** Entreprise à qui imputer l'appel IA : REGULATORY_WATCH_COMPANY_ID si défini, sinon la première entreprise d'un administrateur de la plateforme. */
async function platformCompany(db: SupabaseClient, fallback?: string): Promise<string> {
  const env = process.env["REGULATORY_WATCH_COMPANY_ID"];
  if (env) return env;
  if (fallback) return fallback;
  const admins = await db.from("platform_admins").select("user_id").limit(1);
  const uid = (admins.data?.[0] as { user_id?: string } | undefined)?.user_id;
  if (uid) {
    const c = await db.from("companies").select("id").eq("owner_id", uid).order("created_at").limit(1);
    const id = (c.data?.[0] as { id?: string } | undefined)?.id;
    if (id) return id;
  }
  throw new Error("Aucune entreprise de plateforme trouvée pour imputer l'appel IA.");
}

/** Une catégorie à la fois (réponse rapide, sous le délai de l'hébergeur) ; sans catégorie : tout en un appel (lent, à éviter). Ajoute les nouvelles actualités du jour (les liens déjà présents sont ignorés) et purge celles de plus de 120 jours. */
export async function refreshTradeNews(adminCompanyId?: string, categoryIndex?: number): Promise<{ added: number; found: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient;
  const companyId = await platformCompany(db, adminCompanyId);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  const { askClaude } = await import("./ai.server");
  const category = categoryIndex === undefined ? undefined : NEWS_CATEGORIES[categoryIndex];
  if (categoryIndex !== undefined && !category) throw new Error("Catégorie inconnue");
  const p = newsPrompt(today, category);
  const text = String(await askClaude({ supabase: db, companyId, kind: "trade_news", system: p.system, content: p.content, maxTokens: category ? 1200 : 4000, quota: "none", webSearch: { domains: NEWS_DOMAINS, maxUses: category ? 2 : 8 } }));
  const items = parseNews(text, today);
  if (items.length === 0) return { added: 0, found: 0 };
  const urls = items.map((i) => i.url);
  const have = await db.from("trade_news").select("url").in("url", urls);
  if (have.error) throw new Error("Lecture du journal impossible");
  const known = new Set((have.data ?? []).map((r: { url: string }) => r.url));
  const fresh = items.filter((i) => !known.has(i.url));
  if (fresh.length) { const ins = await db.from("trade_news").insert(fresh); if (ins.error) throw new Error("Enregistrement du journal impossible"); }
  const cutoff = new Date(Date.now() - 120 * 86_400_000).toISOString().slice(0, 10);
  await db.from("trade_news").delete().lt("published_on", cutoff);
  return { added: fresh.length, found: items.length };
}
