import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const input = (v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v);

/** L'utilisateur doit voir la société (RLS) ; le jeton bancaire, lui, ne quitte jamais le serveur. */
async function guard(context: { supabase: unknown }, companyId: string) {
  const r = await (context.supabase as SupabaseClient)
    .from("companies")
    .select("id")
    .eq("id", companyId)
    .maybeSingle();
  if (!r.data) throw new Error("Société introuvable.");
}

export const bankConnectStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    await guard(context, data.companyId);
    const { powensConfigured } = await import("./powens.server");
    const { admin } = await import("./team.server");
    const db = (await admin()) as unknown as SupabaseClient;
    const c = await db
      .from("bank_connections")
      .select("last_sync_at,last_error,pending_state")
      .eq("company_id", data.companyId)
      .maybeSingle();
    const row = c.data as {
      last_sync_at: string | null;
      last_error: string | null;
      pending_state: string | null;
    } | null;
    return {
      configured: powensConfigured(),
      connected: Boolean(row?.last_sync_at),
      lastSync: row?.last_sync_at ?? null,
      error: row?.last_error ?? null,
    };
  });

export const startBankConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    await guard(context, data.companyId);
    const p = await import("./powens.server");
    if (!p.powensConfigured())
      throw new Error("La connexion bancaire n'est pas encore activée sur ce logiciel.");
    return { url: await p.startConnection(data.companyId) };
  });

export const syncBankNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    await guard(context, data.companyId);
    const p = await import("./powens.server");
    try {
      return await p.syncCompany(data.companyId);
    } catch {
      throw new Error("Actualisation impossible pour le moment. Réessayez dans quelques minutes.");
    }
  });

export const disconnectBank = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    await guard(context, data.companyId);
    await (await import("./powens.server")).disconnect(data.companyId);
    return { ok: true };
  });
