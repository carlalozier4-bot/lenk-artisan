/**
 * Paiement des séjours (pur, sans accès base) : échéancier acompte / solde, état d'impayé et niveau d'accès du voyageur
 * à sa page « Mon séjour ». Montants en euros, calculés au centime.
 */
export type PaymentRules = {
  deposit_percent: number; // acompte demandé à la réservation (0 à 100)
  deposit_due_days: number; // délai pour payer l'acompte après la réservation
  balance_days_before: number; // le solde est dû X jours avant l'arrivée
  grace_days: number; // tolérance avant annulation automatique
};
export const DEFAULT_RULES: PaymentRules = { deposit_percent: 30, deposit_due_days: 3, balance_days_before: 14, grace_days: 2 };

export type PayBooking = {
  status: string;
  total_ttc: number;
  paid: number; // somme des paiements reçus
  arrival: string; // AAAA-MM-JJ
  created_on: string; // jour de la réservation
  platform_paid: boolean; // le canal encaisse lui-même le voyageur
};

export type PayState =
  | "plateforme" // payé à la plateforme : rien à suivre
  | "soldee"
  | "gratuite"
  | "acompte_a_regler" // acompte attendu, délai pas encore dépassé
  | "acompte_en_retard"
  | "solde_a_venir" // acompte reçu, solde pas encore exigible
  | "solde_a_regler" // solde exigible, délai pas encore dépassé
  | "solde_en_retard"
  | "inactive"; // séjour annulé ou terminé

export type Plan = {
  total: number;
  paid: number;
  remaining: number;
  deposit: number; // acompte total exigé
  depositDue: string;
  balanceDue: string;
  state: PayState;
  overdueDays: number;
  /** Ce qu'il faut payer maintenant pour retrouver l'accès (0 si rien). */
  payNow: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
export const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

export function paymentPlan(b: PayBooking, rules: PaymentRules, today: string): Plan {
  const total = r2(Math.max(0, b.total_ttc));
  const paid = r2(Math.max(0, b.paid));
  const remaining = r2(Math.max(0, total - paid));
  // Réservation faite tard (dans la fenêtre du solde) : tout est exigé en une fois, dans le délai de l'acompte.
  const late = daysBetween(b.created_on, b.arrival) <= rules.balance_days_before;
  const pct = late ? 100 : rules.deposit_percent;
  const deposit = r2(Math.min(total, Math.ceil(((total * pct) / 100) * 100 - 1e-9) / 100));
  const depositDue = addDays(b.created_on, rules.deposit_due_days);
  const balanceDue = late ? depositDue : addDays(b.arrival, -rules.balance_days_before);
  const base = { total, paid, remaining, deposit, depositDue, balanceDue, overdueDays: 0, payNow: 0 };
  if (b.status === "Annulée" || b.status === "No-show" || b.status === "Terminée") return { ...base, state: "inactive" };
  if (b.platform_paid) return { ...base, state: "plateforme" };
  if (total === 0) return { ...base, state: "gratuite" };
  if (remaining < 0.005) return { ...base, state: "soldee" };
  if (paid + 0.005 < deposit) {
    const late1 = today > depositDue;
    return { ...base, state: late1 ? "acompte_en_retard" : "acompte_a_regler", overdueDays: late1 ? daysBetween(depositDue, today) : 0, payNow: r2(deposit - paid) };
  }
  if (today >= balanceDue) {
    const late2 = today > balanceDue;
    return { ...base, state: late2 ? "solde_en_retard" : "solde_a_regler", overdueDays: late2 ? daysBetween(balanceDue, today) : 0, payNow: remaining };
  }
  return { ...base, state: "solde_a_venir" };
}

export const STATE_LABEL: Record<PayState, string> = {
  plateforme: "Payé via la plateforme",
  soldee: "Soldée",
  gratuite: "Sans paiement",
  acompte_a_regler: "Acompte à régler",
  acompte_en_retard: "Acompte en retard",
  solde_a_venir: "Solde à venir",
  solde_a_regler: "Solde à régler",
  solde_en_retard: "Solde en retard",
  inactive: "—",
};
export const isOverdue = (s: PayState) => s === "acompte_en_retard" || s === "solde_en_retard";
export const isUnpaid = (s: PayState) => isOverdue(s) || s === "acompte_a_regler" || s === "solde_a_regler";

/**
 * Accès du voyageur à sa page « Mon séjour » :
 * - « complet » : séjour réglé (ou payé à la plateforme) → adresse exacte, code, instructions d'arrivée ;
 * - « résumé » : acompte reçu, solde pas encore exigible ou dans son délai → dates et montants, sans les informations d'arrivée ;
 * - « bloqué » : acompte non reçu ou paiement en retard → seul le montant à régler est affiché, aucun détail du séjour.
 */
export type GuestAccess = "complet" | "resume" | "bloque";
export function guestAccess(state: PayState): GuestAccess {
  switch (state) {
    case "soldee":
    case "plateforme":
    case "gratuite":
      return "complet";
    case "solde_a_venir":
    case "solde_a_regler":
      return "resume";
    default:
      return "bloque";
  }
}

/** Séjour à libérer automatiquement : impayé et délai de tolérance dépassé (jamais si quelque chose a été reçu et que seul le solde manque, sauf à J-grace après l'échéance du solde). */
export function shouldAutoCancel(p: Plan, rules: PaymentRules): boolean {
  return isOverdue(p.state) && p.overdueDays > rules.grace_days;
}

/** Relance à envoyer ? Au plus une fois tous les 4 jours, 4 fois maximum, à partir de 3 jours avant l'échéance. */
export function reminderDue(p: Plan, today: string, count: number, lastOn: string | null): boolean {
  if (!isUnpaid(p.state) || count >= 4) return false;
  const due = p.state.startsWith("acompte") ? p.depositDue : p.balanceDue;
  if (daysBetween(today, due) > 3) return false;
  return !lastOn || daysBetween(lastOn, today) >= 4;
}
