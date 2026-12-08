import type { BillingLot } from "@/types/btp";
export const money = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export function calculateSituationBilling(lots: BillingLot[], retentionRate = 5, prorataRate = 0, advanceThisMonth = 0) {
  if (![retentionRate, prorataRate, advanceThisMonth].every(Number.isFinite) || retentionRate < 0 || retentionRate > 5 || prorataRate < 0 || prorataRate > 100 || advanceThisMonth < 0) throw new Error("Déduction invalide : retenue limitée à 5 %");
  let cumulativeHT = 0; let monthHT = 0;
  const vatBases: Record<string, number> = {};
  for (const lot of lots) {
    if (![lot.quantity, lot.unitPrice, lot.progress, lot.previousProgress, lot.vatRate, lot.previousBilledHT ?? 0].every(Number.isFinite) || lot.quantity < 0 || lot.unitPrice < 0 || lot.progress < lot.previousProgress || lot.progress > 100 || lot.previousProgress < 0 || (lot.previousBilledHT ?? 0) < 0 || ![0, 5.5, 10, 20].includes(lot.vatRate)) throw new Error("Lot invalide");
    const cumulative = money(lot.quantity * lot.unitPrice * lot.progress / 100);
    cumulativeHT += cumulative;
    // Subtract rounded cumulative amounts, not a separately rounded delta.
    // A repriced amendment must subtract the actual historical billed amount.
    const previous = lot.previousBilledHT ?? money(lot.quantity * lot.unitPrice * lot.previousProgress / 100);
    const month = money(cumulative - previous);
    if (month < 0) throw new Error("Cumul inférieur au HT déjà facturé : un avoir est nécessaire");
    monthHT += month;
    vatBases[String(lot.vatRate)] = money((vatBases[String(lot.vatRate)] ?? 0) + month);
  }
  monthHT = money(monthHT);
  const vat = Object.entries(vatBases).map(([rate, base]) => ({ rate: Number(rate), base, amount: money(base * Number(rate) / 100) }));
  const totalVAT = money(vat.reduce((s, v) => s + v.amount, 0));
  const grossTTC = money(monthHT + totalVAT);
  const retentionTTC = money(grossTTC * retentionRate / 100);
  const prorataTTC = money(grossTTC * prorataRate / 100);
  const payableTTC = money(grossTTC - retentionTTC - prorataTTC - advanceThisMonth);
  if (payableTTC < 0) throw new Error("Acompte ou déductions supérieurs au montant exigible");
  return { cumulativeHT: money(cumulativeHT), monthHT, vat, totalVAT, grossTTC, retentionTTC, prorataTTC, payableTTC };
}
export function calculateRealTimeProfitability(budgetHT: number, plannedCost: number, actual: { materials: number; labour: number; subcontracting: number; equipment: number }) {
  const actualCost = money(Object.values(actual).reduce((s, v) => s + v, 0));
  return { actualCost, margin: money(budgetHT - actualCost), marginPct: budgetHT ? money((budgetHT - actualCost) / budgetHT * 100) : 0, variance: money(actualCost - plannedCost), variancePct: plannedCost ? money((actualCost - plannedCost) / plannedCost * 100) : 0 };
}