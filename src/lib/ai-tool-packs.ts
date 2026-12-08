/**
 * Forfaits IA de LENK Immo : chaque outil a son quota offert par mois et ses packs (crédits sans expiration).
 * Un outil n'utilise jamais le quota d'un autre. Prix TTC en centimes (franchise de TVA), modifiables ici.
 */
export const IMMO_TOOL_KEYS = ["diagnostics", "dictees", "catalogue"] as const;
export type ImmoToolKey = (typeof IMMO_TOOL_KEYS)[number];
export type ToolPack = {
  key: string;
  name: string;
  credits: number;
  amount: number;
  /** Nom commercial et argument de vente affichés dans les Paramètres (facultatifs). */
  title?: string;
  pitch?: string;
};

export const IMMO_TOOLS: Record<
  ImmoToolKey,
  { label: string; unit: string; where: string; free: number; packs: ToolPack[] }
> = {
  diagnostics: {
    label: "Lecture IA des diagnostics",
    unit: "diagnostic",
    where: "Diagnostics & conformité (DDT)",
    free: 2,
    packs: [
      { key: "diag5", name: "LENK OS — Pack 5 lectures de diagnostics", credits: 5, amount: 500 },
      {
        key: "diag20",
        name: "LENK OS — Pack 20 lectures de diagnostics",
        credits: 20,
        amount: 1600,
      },
      {
        key: "diag60",
        name: "LENK OS — Pack 60 lectures de diagnostics",
        credits: 60,
        amount: 4200,
      },
    ],
  },
  catalogue: {
    label: "Veille du marché : annonces de votre secteur",
    unit: "annonce",
    where: "Mandats & Transactions → Catalogue des annonces",
    free: 5,
    packs: [
      {
        key: "cat500",
        name: "LENK OS — Veille marché Essentiel",
        title: "Essentiel",
        pitch:
          "Idéal pour démarrer : repérez les nouveautés et baisses de prix d'un petit secteur.",
        credits: 500,
        amount: 1500,
      },
      {
        key: "cat2000",
        name: "LENK OS — Veille marché Agence",
        title: "Agence",
        pitch: "Le plus choisi : tout votre secteur à jour toute l'année, sans y penser.",
        credits: 2000,
        amount: 4900,
      },
      {
        key: "cat6000",
        name: "LENK OS — Veille marché Réseau",
        title: "Réseau",
        pitch: "Plusieurs secteurs et plusieurs négociateurs : le marché entier sous les yeux.",
        credits: 6000,
        amount: 12900,
      },
      {
        key: "cat15000",
        name: "LENK OS — Veille marché Groupe",
        title: "Groupe",
        pitch: "Pour les groupes et franchises : grande couverture, toutes vos agences et zones.",
        credits: 15000,
        amount: 27900,
      },
    ],
  },
  dictees: {
    label: "Dictées vocales (comptes rendus de gestion et de visite)",
    unit: "dictée",
    where: "Comptes rendus de gestion et bons de visite",
    free: 2,
    packs: [
      { key: "dict10", name: "LENK OS — Pack 10 dictées vocales", credits: 10, amount: 500 },
      { key: "dict40", name: "LENK OS — Pack 40 dictées vocales", credits: 40, amount: 1600 },
      { key: "dict120", name: "LENK OS — Pack 120 dictées vocales", credits: 120, amount: 3900 },
    ],
  },
};

export const toolPackOf = (tool: string, pack: string): ToolPack | undefined =>
  (IMMO_TOOL_KEYS as readonly string[]).includes(tool)
    ? IMMO_TOOLS[tool as ImmoToolKey].packs.find((p) => p.key === pack)
    : undefined;
