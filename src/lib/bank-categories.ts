import { EXPENSE_POSTS, INCOME_POSTS } from "./account-analysis";

/**
 * Propositions de catégorie pour un mouvement bancaire sans pièce, d'après son libellé. Ce sont des pistes : l'utilisateur coche et valide,
 * rien n'est jamais classé d'office. Sens respecté (un débit ne reçoit qu'une catégorie de dépense, un crédit qu'une catégorie d'encaissement).
 */
const fold = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("fr");

const DEBIT_RULES: [RegExp, (typeof EXPENSE_POSTS)[number]][] = [
  [/\b(frais|commission|cotis(ation)?\.? carte|tenue de compte|agios?|abonnement (bancaire|compte)|frais tenue|prelevement commission|com\. ?(carte|virement))\b/, "Frais bancaires & financiers"],
  [/\b(interets? (debiteurs?|de retard)|int\. debit)\b/, "Frais bancaires & financiers"],
  [/\b(dgfip|dgfip|impots?|tresor public|cfe|taxe fonciere|taxe)\b/, "Impôts, taxes & TVA"],
  [/\b(assurance|axa|maaf|hiscox|allianz|mma|sma btp|generali|groupama|decennale)\b/, "Assurances professionnelles"],
  [/\b(carburant|station|totalenergies|total access|esso|shell|bp|avia|leclerc station)\b/, "Carburant"],
  [/\b(vinci|sanef|aprr|autoroute|peage|ulys|telepeage)\b/, "Véhicules (entretien, leasing, péages)"],
  [/\b(orange|sfr|bouygues|free mobile|free|ovh telecom)\b/, "Téléphone & internet"],
  [/\b(google|microsoft|adobe|ovh|notion|canva|openai|anthropic|lovable|netlify|supabase|stripe|dropbox|zoom|apple\.com|icloud)\b/, "Logiciels & abonnements"],
  [/\b(loyer)\b/, "Loyer & charges de locaux"],
  [/\b(edf|engie|veolia|suez|enedis)\b/, "Énergie des locaux (électricité, eau, gaz)"],
  [/\b(echeance pret|remboursement pret|pret |credit immo|echeance credit)\b/, "Remboursement d'emprunt"],
  [/\b(restaurant|resto|brasserie|boulangerie|mcdo|mc donald|kfc|burger|sncf|uber|taxi)\b/, "Déplacements & repas"],
  [/\b(virement interne|vir\.? interne|compte a compte)\b/, "Virement interne entre mes comptes (sortie)"],
  [/\b(expert[- ]comptable|comptab|avocat|huissier|greffe|infogreffe)\b/, "Comptabilité & juridique"],
  [/\b(formation)\b/, "Formation professionnelle"],
  [/\b(mutuelle|prevoyance|probtp|pro btp|cibtp|caisse conges)\b/, "Mutuelle, prévoyance & caisses BTP (salariés)"],
  [/\b(location|loxam|kiloutou|hertz)\b/, "Location de matériel & d'engins"],
];
const CREDIT_RULES: [RegExp, (typeof INCOME_POSTS)[number]][] = [
  [/\b(subvention|aide|prime)\b/, "Subventions & aides"],
  [/\b(interets? (crediteurs?|bancaires?)|int\. cred)\b/, "Intérêts & produits financiers"],
  [/\b(virement interne|vir\.? interne|compte a compte)\b/, "Virement interne entre mes comptes (entrée)"],
  [/\b(remboursement tva|credit de tva|dgfip tva)\b/, "Remboursement de TVA (crédit de TVA)"],
  [/\b(indemnite assurance|sinistre)\b/, "Indemnités d'assurance"],
  [/\b(deblocage|pret )\b/, "Déblocage d'emprunt"],
];

export function suggestPost(label: string, amount: number): string | null {
  const l = fold(label);
  for (const [re, post] of amount < 0 ? DEBIT_RULES : CREDIT_RULES) if (re.test(l)) return post;
  return null;
}

/** Catégories permises pour un mouvement selon son sens. */
export const postsFor = (amount: number): readonly string[] => (amount < 0 ? EXPENSE_POSTS : INCOME_POSTS);
export const postAllowed = (post: string, amount: number) => postsFor(amount).includes(post);
