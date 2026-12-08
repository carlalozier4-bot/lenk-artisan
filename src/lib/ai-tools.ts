import { z } from "zod";
import { AI_PACKS, ANALYSIS_PACKS, CHAT_PACKS, IMPORT_PACK } from "./billing";

/**
 * Outils IA achetables : chacun a son propre solde de crédits (colonne de companies), sans expiration.
 * Les crédits achetés ne sont JAMAIS remis à zéro : seul le quota offert du mois se renouvelle (il est recalculé chaque mois à partir de l'usage),
 * et les crédits offerts à l'inscription restent en plus.
 */
export const AI_TOOL_KEYS = ["receipts", "imports", "analyses", "chat"] as const;
export type AiToolKey = (typeof AI_TOOL_KEYS)[number];

export type AiPack = { key: string; label: string; credits: number; amount: number };

const fromCatalog = (o: Record<string, { key: string; name: string; credits: number; amount: number }>, unit: string): AiPack[] =>
  Object.values(o).map((p) => ({ key: p.key, label: `${p.credits} ${unit}${p.credits > 1 ? "s" : ""}`, credits: p.credits, amount: p.amount }));

/** Imports : un seul pack, 12 imports pour 9 € (achat manuel comme rachat automatique). */
const importPacks: AiPack[] = [{ key: IMPORT_PACK.key, label: `${IMPORT_PACK.credits} imports`, credits: IMPORT_PACK.credits, amount: IMPORT_PACK.amount }];

export const AI_TOOL_DEFS: Record<AiToolKey, {
  key: AiToolKey; buyLabel: string; unit: string; column: "ai_credits" | "import_credits" | "analysis_credits" | "chat_credits";
  grantRpc: string; packs: AiPack[]; thresholds: number[]; defaultThreshold: number; defaultPack: string;
}> = {
  receipts: { key: "receipts", buyLabel: "Acheter plus de lectures", unit: "lecture", column: "ai_credits", grantRpc: "grant_ai_credits", packs: fromCatalog(AI_PACKS, "lecture"), thresholds: [1, 3, 5, 10, 20], defaultThreshold: 3, defaultPack: "pack30" },
  imports: { key: "imports", buyLabel: "Acheter plus d’imports de relevés", unit: "import", column: "import_credits", grantRpc: "grant_import_credits", packs: importPacks, thresholds: [1, 2, 3, 5], defaultThreshold: 1, defaultPack: "import12" },
  analyses: { key: "analyses", buyLabel: "Acheter plus d’analyses", unit: "analyse", column: "analysis_credits", grantRpc: "grant_analysis_credits", packs: fromCatalog(ANALYSIS_PACKS, "analyse"), thresholds: [1, 2, 3, 5], defaultThreshold: 1, defaultPack: "analyse6" },
  chat: { key: "chat", buyLabel: "Acheter plus de messages", unit: "message", column: "chat_credits", grantRpc: "grant_chat_credits", packs: fromCatalog(CHAT_PACKS, "message"), thresholds: [1, 3, 5, 10], defaultThreshold: 3, defaultPack: "chat30" },
};

export const AI_CAP_CHOICES = [1000, 2000, 5000, 10000, 20000, 50000];

export const packOf = (tool: AiToolKey, key: string): AiPack | undefined => AI_TOOL_DEFS[tool].packs.find((p) => p.key === key);

export const aiAutoRechargeSchema = z.object({
  tool: z.enum(AI_TOOL_KEYS),
  enabled: z.boolean(),
  threshold: z.number().int().min(1).max(100),
  pack: z.string().min(1).max(20),
  monthlyCapCents: z.number().int().min(500).max(100000),
  consent: z.boolean(),
}).refine((v) => Boolean(packOf(v.tool, v.pack)), { message: "Pack inconnu pour cet outil", path: ["pack"] });
export type AiAutoRecharge = z.infer<typeof aiAutoRechargeSchema>;

export const defaultAiAutoRecharge = (tool: AiToolKey): AiAutoRecharge => ({
  tool, enabled: false, threshold: AI_TOOL_DEFS[tool].defaultThreshold, pack: AI_TOOL_DEFS[tool].defaultPack, monthlyCapCents: 5000, consent: false,
});

/** Faut-il racheter ? Solde sous le seuil et plafond mensuel non dépassé par ce rachat. */
export function shouldAutoRechargeAi(cfg: { enabled: boolean; threshold: number; pack: string; monthlyCapCents: number; consent: boolean }, tool: AiToolKey, balance: number, spentThisMonthCents: number): boolean {
  const pack = packOf(tool, cfg.pack);
  return Boolean(pack) && cfg.enabled && cfg.consent && balance < cfg.threshold && spentThisMonthCents + (pack?.amount ?? Infinity) <= cfg.monthlyCapCents;
}
