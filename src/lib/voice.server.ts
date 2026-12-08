import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, myMembership } from "./team.server";
import { VOICE_COMMANDS, type VoiceCommand } from "./voice";

/** Qui parle : le dirigeant de l'entreprise, ou un membre de l'équipe ayant le droit lié à la commande. */
export async function voiceActor(userId: string, companyId: string | undefined, supabase: SupabaseClient, command: VoiceCommand) {
  if (companyId) {
    const own = await supabase.from("companies").select("id").eq("id", companyId).eq("owner_id", userId).maybeSingle();
    if (own.data) return { owner: true as const, companyId, svc: await admin(), name: "Dirigeant", employeeId: undefined as string | undefined, worker: null as { id: string; name: string; projectIds: string[] } | null };
  }
  const m = await myMembership(userId, VOICE_COMMANDS[command].perm);
  if (!m) throw new Error("Cette commande vocale n’est pas autorisée pour votre compte.");
  return { owner: false as const, companyId: m.companyId, svc: m.svc, name: m.employee?.name ?? m.worker?.name ?? "", employeeId: m.employee?.id, worker: m.worker };
}

/** Crédit dédié à la commande : gratuité du mois, puis crédits achetés pour la personne, puis réserve de l'entreprise. Rendu si la dictée échoue. */
export type CreditTaken = { consumed: boolean; source: "free" | "personal" | "company" };
export async function takeCredit(svc: SupabaseClient, companyId: string, command: VoiceCommand, userId?: string): Promise<CreditTaken> {
  const { data, error } = await svc.rpc("voice_authorize", { _company: companyId, _command: command, ...(userId ? { _user: userId } : {}) });
  const v = data as { allowed?: boolean; used?: number; allowance?: number; consumed_credit?: boolean; source?: string } | null;
  if (error || !v || typeof v.allowed !== "boolean") throw new Error("Suivi de consommation indisponible.");
  if (!v.allowed) throw new Error(`Vous avez utilisé vos ${v.allowance ?? 0} commandes vocales « ${VOICE_COMMANDS[command].label} » du mois. Achetez des crédits pour continuer.`);
  const source = v.source === "personal" ? "personal" : v.source === "company" ? "company" : "free";
  if (v.consumed_credit === true && source === "company") { const { maybeAutoRecharge } = await import("./voice-autorecharge.server"); await maybeAutoRecharge(svc, companyId, command, userId, source); }
  return { consumed: v.consumed_credit === true, source };
}
export async function refund(svc: SupabaseClient, companyId: string, command: VoiceCommand, taken: CreditTaken, userId?: string) {
  if (!taken.consumed) return;
  try { await svc.rpc("voice_refund_credit", { _company: companyId, _command: command, ...(userId ? { _user: userId } : {}), _source: taken.source }); } catch { /* le support peut rendre le crédit */ }
}
