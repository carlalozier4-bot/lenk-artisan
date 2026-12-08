import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { isArticleUrl, type NewsItem } from "./trade-news";

export const listTradeNews = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const r = await (context.supabase as unknown as SupabaseClient).from("trade_news").select("id,url,title,summary,category,trades,source,published_on").order("published_on", { ascending: false }).limit(150);
  if (r.error) throw new Error("Le journal n’a pas pu être chargé.");
  return ((r.data ?? []) as (NewsItem & { id: string })[]).filter((n) => isArticleUrl(n.url));
});

/** Actualisation à la demande : réservée à l'administrateur de la plateforme. */
export const refreshTradeNewsNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ category: z.number().int().min(0).max(6) }).parse(v)).handler(async ({ data, context }) => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient;
  const a = await db.from("platform_admins").select("user_id").eq("user_id", context.userId).maybeSingle();
  if (a.error || !a.data) throw new Error("Accès réservé à l'administrateur de la plateforme.");
  const c = await db.from("companies").select("id").eq("owner_id", context.userId).order("created_at").limit(1);
  const { refreshTradeNews } = await import("./trade-news.server");
  return refreshTradeNews((c.data?.[0] as { id?: string } | undefined)?.id, data.category);
});
