/**
 * Estimation indicative du coût de l'IA (en euros). Les tarifs ci-dessous sont des hypothèses :
 * à vérifier sur console.anthropic.com puis à ajuster ici.
 */
export const INPUT_EUR_PER_MILLION_TOKENS = 2.8;
export const OUTPUT_EUR_PER_MILLION_TOKENS = 14;

export function estimateCostEur(inputTokens: number, outputTokens: number): number {
  const cost = (inputTokens * INPUT_EUR_PER_MILLION_TOKENS + outputTokens * OUTPUT_EUR_PER_MILLION_TOKENS) / 1_000_000;
  return Math.round(cost * 100) / 100;
}
