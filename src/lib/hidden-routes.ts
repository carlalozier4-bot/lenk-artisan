/**
 * Pages héritées d'autres versions métier (BTP, Immobilier, Hôtellerie, Automobile) restées dans le code commun.
 * Elles ne sont dans aucun menu de la version Automobile ; leur adresse renvoie vers l'accueil de l'application.
 * Pour réactiver une page, retirez-la simplement de cette liste.
 */
export const HIDDEN_ROUTES: ReadonlySet<string> = new Set([
  "agenda",
  "arrivees-departs",
  "bareme",
  "baux",
  "biens-geres",
  "bons-de-visite",
  "calendriers",
  "canaux",
  "candidats-location",
  "charges-biens",
  "chiffrage",
  "comptes-rendus",
  "demandes",
  "diagnostics",
  "engins",
  "etats-des-lieux",
  "extras-sejours",
  "grille-tarifaire",
  "hub-extras",
  "linge",
  "logements",
  "logistique",
  "loyers",
  "menage",
  "negociateurs",
  "ouvrages",
  "photos-chantier",
  "pipeline",
  "planificateur",
  "planning",
  "prestations",
  "rdv",
  "registre-hoguet",
  "reservations",
  "reserver",
  "reversements",
  "saisons",
  "sejour",
  "sous-traitance",
  "taxe-sejour",
  "tickets",
  "trajets",
  "transactions",
  "voyageurs",
]);

/** Vrai si le premier segment de l'adresse est une page masquée dans cette version. */
export const isHiddenPath = (pathname: string): boolean => HIDDEN_ROUTES.has(pathname.split("/")[1] ?? "");
