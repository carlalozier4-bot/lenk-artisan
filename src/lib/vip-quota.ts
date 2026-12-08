/** Chantiers VIP inclus par offre : calcul pur du dépassement du mois (supplément unique par chantier activé au-delà du quota). */
export type VipUsage = { activated: number; included: number; extraPriceCents: number };

export function vipOverage(u: VipUsage): { extra: number; extraCents: number } {
  const extra = Math.max(0, u.activated - u.included);
  return { extra, extraCents: extra * u.extraPriceCents };
}

/** Premier jour du mois courant à Paris, en ISO UTC (approximation à l'heure près suffisante pour un comptage mensuel). */
export function parisMonthStartIso(now: Date): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit" }).format(now);
  return new Date(`${p}-01T00:00:00+01:00`).toISOString();
}
