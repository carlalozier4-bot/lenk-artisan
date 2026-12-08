import type { SupabaseClient } from "@supabase/supabase-js";
import { IMMO_TOOLS, type ImmoToolKey } from "./ai-tool-packs";

/** Décompte d'un usage d'un outil IA Immo : quota offert du mois, puis crédits achetés. Lève une erreur claire si plus rien. */
export async function authorizeTool(svc: SupabaseClient, companyId: string, tool: ImmoToolKey) {
  const r = await svc.rpc("tool_authorize", {
    _company: companyId,
    _tool: tool,
    _free: IMMO_TOOLS[tool].free,
  });
  if (r.error) throw new Error("Vérification du forfait impossible, réessayez.");
  const v = r.data as { allowed: boolean; consumed_credit?: boolean; used?: number; free?: number };
  if (!v.allowed)
    throw new Error(
      `Forfait « ${IMMO_TOOLS[tool].label} » épuisé : ${String(v.free)} offert(s) par mois déjà utilisé(s). Achetez un pack dans Paramètres → Forfaits IA.`,
    );
  return { paid: Boolean(v.consumed_credit) };
}

export async function refundTool(
  svc: SupabaseClient,
  companyId: string,
  tool: ImmoToolKey,
  paid: boolean,
) {
  try {
    await svc.rpc("tool_refund", { _company: companyId, _tool: tool, _paid: paid });
  } catch {
    /* le remboursement ne doit jamais masquer l'erreur d'origine */
  }
}
