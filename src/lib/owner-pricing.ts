/** Tarifs de l'espace propriétaire payant. */

/** Tarif par défaut demandé par l'agence au propriétaire : 49 € TTC par an (modifiable par l'agence). */
export const OWNER_DEFAULT_PRICE_CENTS = 4900;

/** Ce que l'agence paie à LENK OS par profil propriétaire actif et par mois (dégressif par tranche, en centimes). */
export const OWNER_PROFILE_TIERS = [
  { upTo: 50, cents: 150 },
  { upTo: 200, cents: 100 },
  { upTo: Infinity, cents: 70 },
] as const;

/** Coût mensuel pour `n` profils propriétaires actifs (tranches successives, chaque tranche au tarif qui lui est propre). */
export function ownerProfilesMonthlyCents(n: number): number {
  let left = Math.max(0, Math.floor(n)),
    from = 0,
    total = 0;
  for (const t of OWNER_PROFILE_TIERS) {
    const size = Math.min(left, t.upTo - from);
    total += size * t.cents;
    left -= size;
    from = t.upTo;
    if (left <= 0) break;
  }
  return total;
}

/** Un accès est ouvert si l'agence n'a fixé aucun prix, ou si la période payée n'est pas terminée. */
export const ownerAccessOpen = (priceCents: number, paidUntil: string | null, now = Date.now()) =>
  priceCents <= 0 || (paidUntil !== null && new Date(paidUntil).getTime() > now);

/** Nouvelle fin de période : un an, ajouté à la fin de période en cours si elle n'est pas dépassée. */
export function nextPaidUntil(current: string | null, now = Date.now()): string {
  const base = Math.max(now, current ? new Date(current).getTime() : 0);
  const d = new Date(base);
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString();
}

/**
 * Part de LENK OS prélevée automatiquement sur chaque paiement annuel d'un propriétaire (frais d'application Stripe) :
 * 12 mois au tarif de la tranche où se place ce profil. LENK OS est payé au moment même où l'agence encaisse, sans facture à relancer.
 */
export function ownerYearlyFeeCents(activeProfiles: number, priceCents: number): number {
  const rank = Math.max(1, Math.floor(activeProfiles) + 1);
  const tier = OWNER_PROFILE_TIERS.find((t) => rank <= t.upTo)!;
  // Jamais plus de la moitié du prix payé par le propriétaire.
  return Math.min(tier.cents * 12, Math.floor(priceCents / 2));
}
