/** Catégories des factures de fonctionnement de l'entreprise (règles pures, partagées client / serveur). */
export const OPERATING_CATEGORIES = ["Téléphone & internet", "Assurance", "Carburant", "Énergie (eau, électricité, gaz)", "Loyer & charges de locaux", "Logiciels & abonnements", "Entretien & réparations", "Comptabilité & juridique", "Fournitures & petit matériel", "Autre"] as const;
export type OperatingCategory = (typeof OPERATING_CATEGORIES)[number];
