/**
 * Prévision de trésorerie à 30 / 60 / 90 jours (Livre Journal du Sheet, « moteur prédictif »).
 * Fonctions pures : encaissements attendus par échéance, charges fixes, sorties variables,
 * solde projeté cumulé, point bas et statut de risque.
 */
export type ForecastInvoice = {
  id: string;
  status?: string | null | undefined;
  issue_date?: string | null;
  due_date?: string | null;
  payable_ttc?: number | null;
  total_ttc?: number | null;
};
export type ForecastReceipt = { invoice_id: string; amount_ttc: number | string };
export type ForecastCharge = { monthly_amount: number | string; active?: boolean };

export type RiskLevel = "overdraft" | "watch" | "healthy";
export type Horizon = {
  days: 30 | 60 | 90;
  inflows: number;
  fixedOut: number;
  variableOut: number;
  net: number;
  balance: number;
  risk: RiskLevel;
};
export type CashForecast = {
  startBalance: number;
  overdue: number;
  horizons: Horizon[];
  lowest: { balance: number; days: 30 | 60 | 90 };
  netCushion: number;
  risk: RiskLevel;
};

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const DAY = 86_400_000;
const CLOSED = new Set(["Payée", "Payé", "Annulée", "Annulé", "Brouillon"]);

/** Reste à encaisser TTC d'une facture émise : net à payer moins les encaissements enregistrés. */
export function outstandingTTC(invoice: ForecastInvoice, receipts: ForecastReceipt[]): number {
  if (!invoice.issue_date || CLOSED.has(invoice.status ?? "")) return 0;
  const due = num(invoice.payable_ttc) > 0 ? num(invoice.payable_ttc) : num(invoice.total_ttc);
  const received = receipts.filter((r) => r.invoice_id === invoice.id).reduce((s, r) => s + num(r.amount_ttc), 0);
  return Math.max(due - received, 0);
}

export function riskOf(balance: number, cushion: number): RiskLevel {
  return balance < 0 ? "overdraft" : balance < cushion ? "watch" : "healthy";
}

export function forecastCash(input: {
  balance: number;
  today: string;
  invoices: ForecastInvoice[];
  receipts: ForecastReceipt[];
  charges: ForecastCharge[];
  variableOut: [number, number, number];
  cushion: number;
}): CashForecast {
  const today = Date.parse(`${input.today}T00:00:00Z`);
  const monthly = input.charges.filter((c) => c.active !== false).reduce((s, c) => s + num(c.monthly_amount), 0);
  const buckets: [number, number, number] = [0, 0, 0];
  let overdue = 0;
  for (const inv of input.invoices) {
    const rest = outstandingTTC(inv, input.receipts);
    if (rest <= 0) continue;
    const days = inv.due_date ? Math.floor((Date.parse(`${inv.due_date}T00:00:00Z`) - today) / DAY) : 0;
    if (days < 0) overdue += rest; // en retard : attendu dès la 1re période
    if (days <= 30) buckets[0] += rest;
    else if (days <= 60) buckets[1] += rest;
    else if (days <= 90) buckets[2] += rest;
    // au-delà de 90 jours : hors horizon
  }
  let balance = input.balance;
  const horizons = ([30, 60, 90] as const).map((days, i) => {
    const variableOut = Math.max(num(input.variableOut[i as 0 | 1 | 2]), 0);
    const net = buckets[i as 0 | 1 | 2] - monthly - variableOut;
    balance += net;
    return { days, inflows: buckets[i as 0 | 1 | 2], fixedOut: monthly, variableOut, net, balance, risk: riskOf(balance, input.cushion) };
  });
  const lowestH = horizons.reduce((a, b) => (b.balance < a.balance ? b : a));
  return {
    startBalance: input.balance,
    overdue,
    horizons,
    lowest: { balance: lowestH.balance, days: lowestH.days },
    netCushion: lowestH.balance - input.cushion,
    risk: riskOf(lowestH.balance, input.cushion),
  };
}
