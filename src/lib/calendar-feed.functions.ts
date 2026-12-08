import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const input = z.object({ companyId: z.string().uuid(), reset: z.boolean().optional() });

/** Lien privé d'abonnement au planning. Réservé au dirigeant ; « reset » invalide l'ancien lien. */
export const getCalendarFeed = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => input.parse(v)).handler(async ({ data, context }) => {
  const own = await context.supabase.from("companies").select("id").eq("id", data.companyId).eq("owner_id", context.userId).maybeSingle();
  if (own.error || !own.data) throw new Error("Seul le dirigeant peut gérer le lien d’agenda");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
  if (data.reset) await db.from("calendar_feeds").delete().eq("company_id", data.companyId);
  let row = await db.from("calendar_feeds").select("token").eq("company_id", data.companyId).maybeSingle();
  if (!row.data) row = await db.from("calendar_feeds").insert({ company_id: data.companyId }).select("token").single();
  if (row.error || !row.data) throw new Error("Lien d’agenda indisponible");
  const { siteOrigin } = await import("@/lib/email.server");
  return { url: `${siteOrigin()}/api/calendar-feed?t=${String((row.data as { token: string }).token)}` };
});
