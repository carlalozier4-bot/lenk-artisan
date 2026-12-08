/** Rentabilité d'un matériel acheté et fenêtre de revente. Simulation d'après les hypothèses saisies : aucune donnée de marché n'est inventée. */
export type RoiInput = {
  price: number;               // prix d'acquisition HT
  purchaseOn: string | null;   // date d'achat (AAAA-MM-JJ)
  annualBenefit: number;       // économie de location ou revenu facturé par an
  annualCosts: number;         // assurance + entretien + carburant par an
  resaleValueNow: number | null; // estimation de revente aujourd'hui
  depreciationRate: number;    // % de perte de valeur marché par an (dégressif), 0 à 60
};
const MONTH = 1 / 12;
const monthsBetween = (from: string, to: string) => Math.max(0, (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 / 30.4375);
const addMonths = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + Math.round(n)); return d.toISOString().slice(0, 10); };

export const netAnnual = (i: Pick<RoiInput, "annualBenefit" | "annualCosts">) => Math.round((i.annualBenefit - i.annualCosts) * 100) / 100;

/** Valeur de revente à t années de l'achat : dégressive, recalée sur l'estimation actuelle si elle est connue. */
export function resaleAt(i: RoiInput, years: number, today: string): number {
  const d = Math.min(Math.max(i.depreciationRate, 0), 90) / 100;
  const elapsed = i.purchaseOn ? monthsBetween(i.purchaseOn, today) / 12 : 0;
  const anchorYears = i.resaleValueNow != null && i.purchaseOn ? elapsed : 0;
  const anchorValue = i.resaleValueNow != null && i.purchaseOn ? i.resaleValueNow : i.price;
  return Math.max(0, anchorValue * Math.pow(1 - d, years - anchorYears));
}
/** Gain total si l'on revendait à t années : gains cumulés + prix de revente − prix d'achat. */
export const totalGainAt = (i: RoiInput, years: number, today: string) => netAnnual(i) * years + resaleAt(i, years, today) - i.price;

export type RoiResult = {
  netPerYear: number; elapsedYears: number; cumulatedNet: number; paidBackPct: number;
  paybackYears: number | null; paybackDate: string | null;
  breakEvenSaleYears: number | null; breakEvenSaleDate: string | null;
  bestSaleYears: number | null; bestSaleDate: string | null; bestGain: number | null;
  gainIfSoldToday: number | null;
};
/** Calcule le retour sur investissement et la fenêtre de revente (jusqu'à 15 ans après l'achat). */
export function analyse(i: RoiInput, today: string): RoiResult {
  const net = netAnnual(i), elapsed = i.purchaseOn ? monthsBetween(i.purchaseOn, today) / 12 : 0;
  const cumulated = Math.round(net * elapsed * 100) / 100;
  const paidBackPct = i.price > 0 ? Math.max(0, Math.round((cumulated / i.price) * 1000) / 10) : 0;
  const paybackYears = net > 0 && i.price > 0 ? Math.round((i.price / net) * 100) / 100 : null;
  const base = i.purchaseOn;
  let breakEven: number | null = null, best: number | null = null, bestGain = -Infinity;
  for (let m = 1; m <= 180; m++) {
    const t = m * MONTH, g = totalGainAt(i, t, today);
    if (breakEven === null && g >= 0) breakEven = t;
    if (g > bestGain) { bestGain = g; best = t; }
  }
  const dated = (t: number | null) => (t !== null && base ? addMonths(base, t * 12) : null);
  return {
    netPerYear: net, elapsedYears: Math.round(elapsed * 100) / 100, cumulatedNet: cumulated, paidBackPct,
    paybackYears, paybackDate: dated(paybackYears),
    breakEvenSaleYears: breakEven === null ? null : Math.round(breakEven * 100) / 100, breakEvenSaleDate: dated(breakEven),
    bestSaleYears: best === null || bestGain <= -Infinity ? null : Math.round(best * 100) / 100, bestSaleDate: dated(best), bestGain: bestGain === -Infinity ? null : Math.round(bestGain * 100) / 100,
    gainIfSoldToday: base ? Math.round(totalGainAt(i, elapsed, today) * 100) / 100 : null,
  };
}

/** Ratio sur 12 mois, sans amortissement pluriannuel : location sur l'année ÷ prix d'achat payé en entier + frais de l'année. > 1 : acheter se rembourse dès la première année. */
export function rentalRatio12(p: { dailyRental: number; daysPerYear: number; price: number; annualCosts: number }) {
  const ownership = p.price + p.annualCosts;
  const rental = p.dailyRental * p.daysPerYear;
  return {
    rentalPerYear: Math.round(rental * 100) / 100, ownershipPerYear: Math.round(ownership * 100) / 100,
    ratio: ownership > 0 ? Math.round((rental / ownership) * 100) / 100 : null,
    thresholdDays: p.dailyRental > 0 ? Math.ceil(ownership / p.dailyRental) : null,
  };
}
