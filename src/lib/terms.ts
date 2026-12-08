/**
 * Version des conditions générales d'utilisation (CGU) en vigueur.
 * À CHANGER à chaque modification de fond : tous les utilisateurs devront alors
 * les accepter de nouveau à leur prochaine connexion.
 */
export const TERMS_VERSION = "2026-11-22-participation";
export const TERMS_VERSION_LABEL = "Version provisoire du 22 novembre 2026";

/** Informations de l'éditeur affichées dans la page /cgu — à compléter une seule fois. */
export const TERMS_EDITOR = {
  name: "[raison sociale de l’éditeur à compléter]",
  contactEmail: "[adresse e-mail de contact à compléter]",
  deletionDays: 30,
  auditNotice: "une fois par an, sur préavis de 30 jours",
} as const;

export const TERMS_SOURCES = ["inscription", "connexion"] as const;
export type TermsSource = (typeof TERMS_SOURCES)[number];
