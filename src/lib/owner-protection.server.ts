import type { SupabaseClient } from "@supabase/supabase-js";

/** Écrit une ligne au journal des accès propriétaires. Ne bloque jamais l'action d'origine. */
export async function logOwnerAccess(
  db: SupabaseClient,
  e: {
    companyId: string;
    ownerName?: string | null;
    action: string;
    actorId?: string | null;
    detail?: Record<string, unknown>;
  },
) {
  try {
    await db.from("immo_owner_access_log").insert({
      company_id: e.companyId,
      owner_name: e.ownerName ?? null,
      action: e.action,
      actor_id: e.actorId ?? null,
      detail: e.detail ?? {},
    });
  } catch {
    /* le journal ne doit jamais empêcher l'action */
  }
}

/** L'agence est suspendue : facture LENK OS impayée depuis trop longtemps. */
export async function isAgencySuspended(db: SupabaseClient, companyId: string) {
  const r = await db
    .from("immo_agency_suspensions")
    .select("company_id")
    .eq("company_id", companyId)
    .maybeSingle();
  return Boolean(r.data);
}

export const SUSPEND_AFTER_DAYS = 30;
export const SUSPENDED_MESSAGE =
  "Cet espace est momentanément suspendu par votre agence. Contactez-la pour le rétablir.";
