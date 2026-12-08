/**
 * Espaces VIP du négoce automobile : acquéreurs (suivi de commande), déposants (dépôt-vente) et clients gestion de parc.
 * Fonctions pures (testées) : étapes affichées au client et lecture des montants.
 */
import { fleetDue, type AutoRow } from "./auto";

export const AUTO_VIP_KINDS = ["acquereur", "deposant", "flotte"] as const;
export type AutoVipKind = (typeof AUTO_VIP_KINDS)[number];

export const AUTO_VIP_LABEL: Record<AutoVipKind, string> = {
  acquereur: "Espace acquéreur",
  deposant: "Espace déposant",
  flotte: "Espace gestion de parc",
};

/** Ce que le client voit, en une phrase (invitation et écran de gestion). */
export const AUTO_VIP_PITCH: Record<AutoVipKind, string> = {
  acquereur:
    "le suivi de votre commande : préparation, carte grise, livraison, garantie et vos documents",
  deposant:
    "le suivi de la vente de votre véhicule en dépôt-vente : annonces, vues, contacts, essais et reversement",
  flotte: "le suivi de votre parc : véhicules, entretiens, contrôles techniques et échéances",
};

export type Step = { label: string; done: boolean; current: boolean };

const steps = (labels: string[], reached: number): Step[] =>
  labels.map((label, i) => ({ label, done: i < reached, current: i === reached }));

const n = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(v) || 0);

/** Étapes d'un achat : commande, acompte, préparation, carte grise, livraison. */
export function buyerSteps(sale: AutoRow, siv: AutoRow[], vehicle: AutoRow | undefined): Step[] {
  const labels = ["Commande", "Acompte", "Préparation", "Carte grise", "Livraison"];
  if (String(sale.status ?? "") === "Annulée") return steps(labels, 0);
  let reached = 1;
  if (n(sale.deposit) > 0 || ["Acompte reçu", "Payée"].includes(String(sale.status ?? "")))
    reached = 2;
  const prep = String(vehicle?.status ?? "");
  if (reached >= 2 && !/préparation|transit/i.test(prep)) reached = 3;
  const registration = siv.filter((d) => !/achat/i.test(String(d.kind ?? "")));
  if (reached >= 3 && registration.some((d) => String(d.status ?? "") === "Validée")) reached = 4;
  if (String(sale.status ?? "") === "Payée" && /vendu|livré/i.test(prep)) reached = 5;
  return steps(labels, reached);
}

/** Reste à payer par l'acquéreur. */
export const buyerBalance = (sale: AutoRow) =>
  Math.max(0, n(sale.total_ttc ?? n(sale.vehicle_price) + n(sale.siv_fee)) - n(sale.deposit));

/** Étapes d'un dépôt-vente : contrat, mise en ligne, essais, vente, reversement. */
export function depositorSteps(
  consignment: AutoRow,
  listings: AutoRow[],
  testDrives: AutoRow[],
): Step[] {
  const labels = ["Contrat signé", "En ligne", "Essais", "Vendu", "Reversement"];
  let reached = 1;
  if (listings.some((l) => String(l.status ?? "") === "Publiée")) reached = 2;
  if (reached >= 2 && testDrives.some((t) => String(t.outcome ?? "") !== "Annulé")) reached = 3;
  if (String(consignment.status ?? "") === "Vendu") reached = 4;
  if (reached === 4 && consignment.paid_on) reached = 5;
  return steps(labels, reached);
}

/** Totaux d'annonces montrés au déposant (sans aucune donnée sur les acheteurs). */
export function listingTotals(listings: AutoRow[]) {
  return {
    online: listings.filter((l) => String(l.status ?? "") === "Publiée").length,
    views: listings.reduce((t, l) => t + n(l.views), 0),
    contacts: listings.reduce((t, l) => t + n(l.contacts), 0),
  };
}

/** Échéances à 60 jours d'un parc client, triées par véhicule. */
export function fleetAlerts(rows: AutoRow[], today = new Date()) {
  return rows
    .filter((r) => !["Restitué", "Vendu"].includes(String(r.status ?? "")))
    .map((r) => ({
      vehicle: [r.make, r.model, r.plate].filter(Boolean).join(" "),
      due: fleetDue(r, 60, today),
    }))
    .filter((r) => r.due.length > 0);
}
