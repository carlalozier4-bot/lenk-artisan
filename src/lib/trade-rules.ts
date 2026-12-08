import { ALL_TRADES, showsAll } from "@/lib/trades";

/**
 * Rappels réglementaires des artisans et créateurs qui fabriquent et vendent, par activité. `verified` = vérifié sur la
 * source officielle citée ; sinon la source est indiquée comme point de départ, à vérifier. Rappel général, il ne
 * remplace pas un conseil juridique. Reprend la liste « À faire » du classeur « Petit théâtre de cire - Gestion (LENK OS) ».
 */
export type TradeRule = {
  id: string;
  title: string;
  text: string;
  trades: string[] | "all";
  source: string;
  sourceUrl: string;
  verified: boolean;
};

const SP = "https://entreprendre.service-public.fr";
const PARFUMES = ["bougies", "parfums_interieur"];

export const TRADE_RULES: TradeRule[] = [
  {
    id: "declaration",
    title: "Déclarer l'activité et tenir le livre des recettes",
    trades: "all",
    verified: false,
    text: "La micro-entreprise artisanale se déclare sur le guichet unique (immatriculation au registre national des entreprises). Le livre des recettes est obligatoire : LENK OS le remplit avec chaque commande payée. Les factures portent le SIRET dès qu'il est attribué.",
    source: "Service-public.fr, micro-entrepreneur",
    sourceUrl: SP,
  },
  {
    id: "urssaf",
    title: "Déclaration du chiffre d'affaires à l'URSSAF",
    trades: "all",
    verified: false,
    text: "Le CA encaissé se déclare chaque mois ou chaque trimestre selon l'option choisie, même à 0 €. LENK OS calcule le montant estimé mois par mois (onglet URSSAF) avec les taux de vos Paramètres.",
    source: "autoentrepreneur.urssaf.fr",
    sourceUrl: "https://www.autoentrepreneur.urssaf.fr",
  },
  {
    id: "rc_pro",
    title: "Assurance responsabilité civile professionnelle",
    trades: "all",
    verified: false,
    text: "Elle couvre les dommages causés par un produit vendu (brûlure, départ de feu, réaction cutanée…). Non obligatoire pour toutes les activités, mais fortement conseillée dès qu'un produit peut causer un dommage.",
    source: "Service-public.fr, assurances professionnelles",
    sourceUrl: SP,
  },
  {
    id: "vente_distance",
    title: "Vente à distance : rétractation et informations",
    trades: "all",
    verified: false,
    text: "Pour une vente en ligne à une particulière : informations précontractuelles, conditions générales de vente, délai de rétractation de 14 jours (sauf produits personnalisés), médiateur de la consommation à indiquer.",
    source: "Code de la consommation, art. L. 221-1 et suivants",
    sourceUrl: "https://www.legifrance.gouv.fr",
  },
  {
    id: "securite_produits",
    title: "Sécurité générale des produits",
    trades: "all",
    verified: false,
    text: "Tout produit vendu doit être sûr, porter le nom et l'adresse du fabricant et un identifiant (n° de lot). LENK OS attribue un n° de lot à chaque fabrication pour la traçabilité.",
    source: "Règlement (UE) 2023/988 sur la sécurité générale des produits",
    sourceUrl: "https://eur-lex.europa.eu",
  },
  {
    id: "clp",
    title: "Étiquetage CLP des produits parfumés",
    trades: PARFUMES,
    verified: false,
    text: "Bougies, fondants et diffuseurs contenant des parfums classés portent les pictogrammes, mentions de danger et conseils de prudence repris de la fiche de données de sécurité (FDS) ou de la fiche CLP du parfum, au dosage utilisé. Ajoutez aussi les consignes de sécurité d'usage des bougies. Onglet « Étiquettes CLP ».",
    source: "Règlement (CE) 1272/2008 (CLP) ; norme NF EN 15494 (bougies)",
    sourceUrl: "https://echa.europa.eu",
  },
  {
    id: "tests_combustion",
    title: "Tests de combustion avant la vente",
    trades: ["bougies"],
    verified: false,
    text: "Chaque couple cire, mèche, parfum et moule se teste allumé : largeur de cire fondue, hauteur de flamme, fumée, champignon. Ne mettez en vente que les lots validés (onglet « Tests de combustion »).",
    source: "Norme NF EN 15426 (comportement à la combustion)",
    sourceUrl: "https://www.boutique.afnor.org",
  },
  {
    id: "cosmetiques",
    title: "Cosmétiques : personne responsable, dossier et déclaration",
    trades: ["savons_cosmetiques"],
    verified: false,
    text: "Un savon ou cosmétique mis sur le marché nécessite une personne responsable, un dossier d'information produit (DIP) avec évaluation de la sécurité par un évaluateur qualifié, et une notification sur le portail européen CPNP avant la vente.",
    source: "Règlement (CE) 1223/2009 relatif aux produits cosmétiques",
    sourceUrl: "https://eur-lex.europa.eu",
  },
  {
    id: "alimentaire",
    title: "Denrées alimentaires : déclaration et hygiène",
    trades: ["epicerie_fine"],
    verified: false,
    text: "Déclaration de l'activité auprès de la DDPP, plan de maîtrise sanitaire, étiquetage (ingrédients, allergènes, DLC/DDM, lot).",
    source: "Règlement (CE) 852/2004 ; règlement (UE) 1169/2011 (INCO)",
    sourceUrl: SP,
  },
  {
    id: "bijoux",
    title: "Bijoux : nickel, plomb et métaux précieux",
    trades: ["bijoux"],
    verified: false,
    text: "Limites de libération de nickel et de teneur en plomb et cadmium pour les bijoux en contact avec la peau ; poinçon et déclaration à la garantie pour l'or et l'argent.",
    source: "Règlement REACH, annexe XVII",
    sourceUrl: "https://echa.europa.eu",
  },
];

export function rulesFor(chosen: readonly string[] | null | undefined): TradeRule[] {
  return TRADE_RULES.filter(
    (r) =>
      r.trades === "all" || showsAll(chosen) || r.trades.some((t) => (chosen ?? []).includes(t)),
  );
}

/** Risques types à proposer pour le document unique (DUERP). Hors évaluation : à compléter par l'entreprise. */
export type TradeRisk = { name: string; action: string; trades: string[] | "all" };
export const TRADE_RISKS: TradeRisk[] = [
  {
    name: "Brûlures (cire, savon ou matière chaude, four, plaque)",
    action:
      "Bain-marie ou fondoir à thermostat, gants, plan de travail stable et hors de portée des enfants",
    trades: ["bougies", "savons_cosmetiques", "parfums_interieur", "ceramique", "epicerie_fine"],
  },
  {
    name: "Incendie (cire et parfums inflammables, flammes des essais)",
    action:
      "Ne jamais laisser chauffer sans surveillance, extincteur et couverture anti-feu, essais sur support ininflammable",
    trades: ["bougies", "parfums_interieur"],
  },
  {
    name: "Produits chimiques (parfums, colorants, soude, émaux)",
    action:
      "Fiches de données de sécurité à portée de main, gants, lunettes, pièce aérée, flacons étiquetés et fermés",
    trades: ["bougies", "savons_cosmetiques", "parfums_interieur", "ceramique"],
  },
  {
    name: "Coupures et outils (cutter, pinces, machines)",
    action: "Outils rangés et entretenus, gestes loin du corps, trousse de secours",
    trades: "all",
  },
  {
    name: "Postures et gestes répétitifs (préparation des commandes, couture, finitions)",
    action: "Plan de travail à bonne hauteur, pauses, charges portées limitées",
    trades: "all",
  },
];
export function risksFor(chosen: readonly string[] | null | undefined): TradeRisk[] {
  return TRADE_RISKS.filter(
    (r) =>
      r.trades === "all" || showsAll(chosen) || r.trades.some((t) => (chosen ?? []).includes(t)),
  );
}
export { ALL_TRADES };
