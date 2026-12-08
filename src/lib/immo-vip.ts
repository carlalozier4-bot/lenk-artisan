/** Espaces VIP immobiliers : règles pures (étapes, retours anonymisés, pièces à fournir), partagées serveur / écran. */
import { PIPELINE_STAGES, type Row } from "./immo";

export type VipKind = "vendeur" | "bailleur" | "acquereur" | "locataire" | "proprietaire";
export const VIP_KIND_LABEL: Record<VipKind, string> = {
  vendeur: "Espace vendeur",
  bailleur: "Espace bailleur",
  acquereur: "Espace acquéreur",
  locataire: "Espace locataire",
  proprietaire: "Espace propriétaire",
};
export const VIP_DEFAULT_MONTHS = 6;

export type VipStep = { label: string; done: boolean; current: boolean };

/** Étapes de la vente vues par le vendeur, à partir du statut du mandat. */
export function sellerSteps(status: string): VipStep[] {
  const n = Number(String(status).slice(0, 1)) || 1;
  const steps = [
    "Mandat signé",
    "Bien en vente",
    "Offre d'achat",
    "Compromis signé",
    "Acte authentique",
  ];
  const current: number | undefined = ({ 1: 0, 2: 1, 3: 2, 4: 3 } as Record<number, number>)[n];
  const allDone = n === 5 || n === 6,
    stopped = n >= 7;
  return steps.map((label, i) => ({
    label,
    done: allDone || (current !== undefined && i < current) || (stopped && i === 0),
    current: current === i,
  }));
}

/** Étapes vues par l'acquéreur, à partir de l'étape du pipeline (1 à 5). */
export function buyerSteps(stage: number, won: boolean): VipStep[] {
  const labels = [
    "Premier contact",
    "Visites",
    "Offre & négociation",
    "Compromis puis acte",
    "Remise des clés",
  ];
  return labels.map((label, i) => ({
    label,
    done: won ? true : i + 1 < stage,
    current: !won && i + 1 === stage,
  }));
}

/** Pièces à préparer par l'acquéreur selon l'étape (aide-mémoire, à adapter par l'agence). */
export function buyerChecklist(stage: number): string[] {
  const base = ["Pièce d'identité", "Justificatif de domicile"];
  if (stage <= 2)
    return [
      ...base,
      "Simulation ou accord de principe de financement",
      "Critères de recherche à jour",
    ];
  if (stage === 3)
    return [
      ...base,
      "Attestation de financement (banque ou courtier)",
      "Offre d'achat écrite et signée",
    ];
  return [
    ...base,
    "Coordonnées de votre notaire",
    "Offre de prêt définitive (délai prévu au compromis)",
    "Attestation d'assurance habitation pour la remise des clés",
  ];
}

export type VipFeedback = {
  date: string;
  interest: number | null;
  positive: string;
  negative: string;
  price: string;
};
/** Retours de visite pour le vendeur : aucun nom ni coordonnée de visiteur. */
export function anonymizedFeedback(slips: Row[]): VipFeedback[] {
  return slips
    .filter(
      (s) => s.feedback_interest || s.feedback_positive || s.feedback_negative || s.feedback_price,
    )
    .map((s) => ({
      date: String(s.visited_at ?? "").slice(0, 10),
      interest: s.feedback_interest == null ? null : Number(s.feedback_interest),
      positive: String(s.feedback_positive ?? ""),
      negative: String(s.feedback_negative ?? ""),
      price: String(s.feedback_price ?? ""),
    }));
}

export const stageLabel = (stage: unknown) => PIPELINE_STAGES[Number(stage) - 1] ?? "—";
