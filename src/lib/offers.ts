/** Contenu commercial des offres (page d'accueil + page de vente). Les prix viennent de billing.ts : une seule source. */
import {
  INSTALLMENTS,
  PLANS,
  PLANS_S,
  PLANS_SOLO,
  canSplit,
  firstCharge,
  firstYearCost,
  installmentAmount,
  monthlyAt,
  plansFor,
  startMonthly,
  type PayMode,
  type PlanDef,
  type PlanKey,
  type Profile,
} from "./billing";

export const euros = (cents: number) =>
  (cents / 100).toLocaleString("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });

/** Ce que couvrent les frais de fonctionnement mensuels (arguments de la page de vente). */
export const FEES_INCLUDE: { title: string; text: string }[] = [
  {
    title: "Mises à jour continues",
    text: "Chaque évolution, chaque nouveau module et chaque adaptation réglementaire arrive chez vous sans surcoût.",
  },
  {
    title: "Hébergement sécurisé et sauvegardes",
    text: "Vos données sont hébergées, sauvegardées et isolées des autres entreprises. Aucun serveur à gérer.",
  },
  {
    title: "Raccordement à la plateforme agréée",
    text: "La connexion à la plateforme agréée pour la facturation électronique est maintenue et mise à jour pour vous.",
  },
  {
    title: "Aide disponible 24 h/24",
    text: "Assistant intégré et centre d'aide toujours accessibles, de jour comme de nuit, week-end compris.",
  },
  {
    title: "Assistance humaine sous 48 h",
    text: "Une vraie personne vous répond en moins de 48 h sur une ligne WhatsApp directe.",
  },
  {
    title: "Rappels réglementaires du revendeur",
    text: "Déclaration en préfecture, livre de police, déclaration d'achat SIV sous 15 jours, contrôle technique de moins de 6 mois, TVA sur marge, plafond d'espèces : les obligations rappelées au bon moment et mises à jour pour vous.",
  },
];

export type Offer = {
  key: PlanKey;
  name: string;
  tag: string;
  pitch: string;
  highlight?: boolean;
  cta: string;
  features: string[];
};

const BASE = [
  "Tous les modules LENK OS : livre de police & stock VO, registre des achats, frais d'atelier, ventes et acomptes, démarches SIV, garanties, trésorerie, pare-feu fiscal",
  "Coût de revient, marge brute, TVA sur marge et marge nette calculés seuls pour chaque véhicule",
  "Factures de vente VO avec mention légale et forfait carte grise, prêtes pour la facturation électronique",
  "Délai moyen de vente, valeur du stock immobilisé et alertes de conformité en direct",
  "Lecture IA des justificatifs et conseiller fiscal",
];

export const OFFERS: Offer[] = [
  {
    key: "autonome",
    name: PLANS.autonome.short,
    tag: "Je me lance seul",
    pitch:
      "Vous êtes à l'aise avec un logiciel : vous démarrez tout de suite, avec le guide pas à pas et l'aide intégrée.",
    cta: "Choisir l'Essentiel",
    features: [
      ...BASE,
      "Guide de démarrage et assistant intégré",
      "Frais de fonctionnement : mises à jour, hébergement, support",
    ],
  },
  {
    key: "visio",
    name: PLANS.visio.short,
    tag: "Je veux être opérationnel vite",
    highlight: true,
    pitch:
      "On paramètre tout avec vous en visio, on importe vos données et vous repartez avec un outil prêt à servir dès le lendemain.",
    cta: "Choisir l'Accompagné",
    features: [
      "Tout l'Essentiel",
      "Paramétrage complet en visio avec un expert",
      "Reprise de votre stock, de votre livre de police et de vos tiers",
      "Réglage de votre régime de TVA, de votre forfait carte grise, de vos taux et de vos alertes",
      "Prise en main de vos vendeurs et préparateurs",
      "Aide au démarrage pendant les premières semaines",
    ],
  },
  {
    key: "delegation",
    name: PLANS.delegation.short,
    tag: "Je garde ma souplesse",
    pitch:
      "Aucune licence à payer, aucun engagement. Un tarif mensuel fixe, vous arrêtez quand vous voulez.",
    cta: "Choisir l'Abonnement",
    features: [
      ...BASE,
      "Sans engagement, résiliable à tout moment",
      "Mises à jour, hébergement et support inclus",
      "Option : aide au paramétrage en visio (paiement unique)",
    ],
  },
];

/** Prix d'appel (« à partir de ») : le plus bas des deux grilles. */
export function priceFrom(key: PlanKey): { main: string; sub: string; extra: string } {
  const lo = (f: (p: PlanDef) => number) =>
    Math.min(f(PLANS[key]), f(PLANS_S[key]), f(PLANS_SOLO[key]));
  const p = PLANS[key];
  if (p.upfront)
    return {
      main: euros(lo((d) => d.upfront ?? 0)),
      sub: `de licence, ou ${INSTALLMENTS} fois sans frais`,
      extra: `+ frais de fonctionnement dégressifs, jusqu'à ${euros(lo((d) => d.monthly))}/mois · engagement ${p.commitmentMonths} mois`,
    };
  return {
    main: `${euros(lo((d) => d.monthly))}/mois`,
    sub: "sans engagement",
    extra: `Option aide au paramétrage dès ${euros(lo((d) => d.setupAddon ?? 0))}, une seule fois`,
  };
}

/** Détail du premier règlement, entre parenthèses, et suite du calendrier de paiement. */
export function firstChargeText(
  def: PlanDef,
  pay: PayMode,
  setup: boolean,
): { total: number; detail: string; then?: string } {
  const total = firstCharge(def, pay, setup);
  const fees = startMonthly(def);
  if (!def.upfront) {
    const opt =
      setup && def.setupAddon
        ? ` + ${euros(def.setupAddon)} d'aide au paramétrage, une seule fois`
        : "";
    return { total, detail: `${euros(def.monthly)} d'abonnement${opt}` };
  }
  if (pay === "x3" && canSplit(def)) {
    const inst = installmentAmount(def);
    return {
      total,
      detail: `${euros(inst)} de licence + ${euros(fees)} de frais de fonctionnement, qui démarrent tout de suite`,
      then: `Soit ${INSTALLMENTS} règlements de ${euros(total)}/mois, puis ${euros(monthlyAt(def, INSTALLMENTS + 1))}/mois de frais de fonctionnement seuls.`,
    };
  }
  return {
    total,
    detail: `${euros(def.upfront)} de licence + ${euros(fees)} de frais de fonctionnement`,
    then: `Puis ${euros(monthlyAt(def, 2))}/mois de frais de fonctionnement, qui baissent par paliers.`,
  };
}

/** Paliers de fidélité des frais de fonctionnement d'une grille. */
export function ladderOf(def: PlanDef): { when: string; amount: number }[] {
  const out: { when: string; amount: number }[] = [];
  let from = 1;
  for (const step of def.ladder ?? []) {
    out.push({ when: `Mois ${from} à ${from + step.months - 1}`, amount: step.amount });
    from += step.months;
  }
  out.push({ when: `À partir du mois ${from}`, amount: def.monthly });
  return out;
}
export { plansFor };
export type { Profile };
export const yearOne = (key: PlanKey, setup = false) => firstYearCost(PLANS[key], setup);

export const TRADE_STORIES: { key: string; label: string; points: string[] }[] = [
  {
    key: "vo",
    label: "Achat-revente VO",
    points: [
      "Livre de police numéroté, vendeur identifié et justificatif contrôlé",
      "Coût de revient et marge nette de chaque véhicule, avant de fixer le prix",
      "Déclaration d'achat SIV créée d'office et suivie à 15 jours",
    ],
  },
  {
    key: "depot",
    label: "Dépôt-vente",
    points: [
      "Véhicules confiés inscrits au livre de police dès leur réception",
      "Prix affiché, bon de commande et acompte suivis jusqu'à la livraison",
      "Garantie légale et extensions ouvertes à la vente",
    ],
  },
  {
    key: "import",
    label: "Import UE",
    points: [
      "Achats à l'étranger tracés avec leur canal et leur règlement",
      "Quitus fiscal, COC et démarches d'immatriculation suivis",
      "Frais de transport et de remise en état dans le coût de revient",
    ],
  },
  {
    key: "encheres",
    label: "Achats aux enchères",
    points: [
      "Bordereaux BCA / Alcopa rattachés à chaque véhicule",
      "Rotation et valeur du stock immobilisé en direct",
      "Alerte au-delà de 60 jours de parc",
    ],
  },
  {
    key: "utilitaires",
    label: "Véhicules utilitaires",
    points: [
      "Clients professionnels avec SIRET dans le fichier des tiers",
      "Factures prêtes pour la facturation électronique entre entreprises",
      "Marges suivies par énergie et par marque",
    ],
  },
  {
    key: "preparation",
    label: "Préparation & atelier",
    points: [
      "CT, révision, carrosserie, valeting : chaque intervention chiffrée",
      "Reste à payer aux prestataires suivi",
      "Contrôle technique de moins de 6 mois vérifié avant la vente",
    ],
  },
];
