/**
 * Calculs de l'onglet « Fiscalité & Charges » : pare-feu fiscal, seuils de TVA et de micro-entreprise.
 * Fonctions pures. Aucun taux ni seuil n'est écrit ici : tout vient des paramètres de l'entreprise
 * (taux) et de la table versionnée fiscal_rules (seuils).
 */

const eur = (value: number) =>
  value.toLocaleString("fr-FR", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  });
const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export type FiscalRule = {
  key: string;
  value: number;
  valid_from: string;
  valid_to: string | null;
  label: string;
  source: string;
};

/** Valeur d'une règle applicable à une date (ISO yyyy-mm-dd), ou undefined. */
export function ruleAt(rules: FiscalRule[], key: string, isoDate: string): FiscalRule | undefined {
  return rules
    .filter(
      (r) =>
        r.key === key && r.valid_from <= isoDate && (r.valid_to === null || isoDate < r.valid_to),
    )
    .sort((a, b) => b.valid_from.localeCompare(a.valid_from))[0];
}

export type ThresholdLevel =
  "ok" | "watch" | "over_base" | "over_ceiling" | "not_applicable" | "unknown";
export type ThresholdStatus = {
  level: ThresholdLevel;
  /** Part du seuil de référence déjà atteinte (0 à plus de 1), ou null. */
  ratio: number | null;
  reference: number | null;
  remaining: number | null;
  title: string;
  message: string;
  sources: string[];
};

const WATCH_FROM = 0.8;

type VatInput = {
  revenueHT: number;
  vatRegime: string;
  base?: FiscalRule | undefined;
  ceiling?: FiscalRule | undefined;
};

/** Franchise en base de TVA : suit le CA de l'année contre le seuil de base et le seuil majoré. */
export function vatFranchiseStatus({
  revenueHT,
  vatRegime,
  base,
  ceiling,
}: VatInput): ThresholdStatus {
  if (vatRegime !== "franchise") {
    return {
      level: "not_applicable",
      ratio: null,
      reference: null,
      remaining: null,
      title: "TVA",
      message: "Vous facturez la TVA : le suivi du seuil de franchise ne s’applique pas.",
      sources: [],
    };
  }
  if (!base || !ceiling) {
    return {
      level: "unknown",
      ratio: null,
      reference: null,
      remaining: null,
      title: "Franchise de TVA",
      message: "Seuils de franchise indisponibles pour cette année : suivi impossible.",
      sources: [],
    };
  }
  const sources = [base.source];
  const ratio = base.value > 0 ? revenueHT / base.value : null;
  if (revenueHT > ceiling.value) {
    return {
      level: "over_ceiling",
      ratio,
      reference: ceiling.value,
      remaining: money(ceiling.value - revenueHT),
      title: "Seuil majoré de franchise dépassé",
      message: `Votre CA encaissé de l’année dépasse le seuil majoré (${eur(ceiling.value)}). La TVA devient en principe applicable dès ce dépassement : à confirmer sans attendre avec votre comptable.`,
      sources,
    };
  }
  if (revenueHT > base.value) {
    return {
      level: "over_base",
      ratio,
      reference: base.value,
      remaining: money(base.value - revenueHT),
      title: "Seuil de base de franchise dépassé",
      message: `Votre CA encaissé dépasse le seuil de base (${eur(base.value)}) sans atteindre le seuil majoré (${eur(ceiling.value)}). La franchise peut se poursuivre sous conditions : à confirmer avec votre comptable.`,
      sources,
    };
  }
  if (ratio !== null && ratio >= WATCH_FROM) {
    return {
      level: "watch",
      ratio,
      reference: base.value,
      remaining: money(base.value - revenueHT),
      title: "Vous approchez du seuil de franchise",
      message: `Il reste ${eur(money(base.value - revenueHT))} avant le seuil de base (${eur(base.value)}). Préparez le passage à la TVA : le logiciel gère les deux régimes.`,
      sources,
    };
  }
  return {
    level: "ok",
    ratio,
    reference: base.value,
    remaining: money(base.value - revenueHT),
    title: "Franchise de TVA",
    message: `Il reste ${eur(money(base.value - revenueHT))} avant le seuil de base (${eur(base.value)}).`,
    sources,
  };
}

type MicroInput = { revenueHT: number; taxRegime: string; ceiling?: FiscalRule | undefined };

/** Plafond de chiffre d'affaires de la micro-entreprise. */
export function microCeilingStatus({ revenueHT, taxRegime, ceiling }: MicroInput): ThresholdStatus {
  if (!taxRegime.startsWith("micro")) {
    return {
      level: "not_applicable",
      ratio: null,
      reference: null,
      remaining: null,
      title: "Micro-entreprise",
      message: "Votre statut n’est pas la micro-entreprise : pas de plafond de CA à suivre ici.",
      sources: [],
    };
  }
  if (!ceiling) {
    return {
      level: "unknown",
      ratio: null,
      reference: null,
      remaining: null,
      title: "Plafond micro-entreprise",
      message: "Plafond indisponible pour cette année : suivi impossible.",
      sources: [],
    };
  }
  const ratio = ceiling.value > 0 ? revenueHT / ceiling.value : null;
  const sources = [ceiling.source];
  if (revenueHT > ceiling.value) {
    return {
      level: "over_ceiling",
      ratio,
      reference: ceiling.value,
      remaining: money(ceiling.value - revenueHT),
      title: "Plafond micro-entreprise dépassé",
      message: `Votre CA encaissé de l’année dépasse ${eur(ceiling.value)}. Le régime micro n’est perdu que si le plafond est dépassé deux années de suite (année N-1 et N-2) : la sortie prend alors effet au 1er janvier suivant. Un seul dépassement ne suffit pas, mais surveillez l’an prochain et confirmez avec votre comptable.`,
      sources,
    };
  }
  if (ratio !== null && ratio >= WATCH_FROM) {
    return {
      level: "watch",
      ratio,
      reference: ceiling.value,
      remaining: money(ceiling.value - revenueHT),
      title: "Vous approchez du plafond micro",
      message: `Il reste ${eur(money(ceiling.value - revenueHT))} avant le plafond de ${eur(ceiling.value)}.`,
      sources,
    };
  }
  return {
    level: "ok",
    ratio,
    reference: ceiling.value,
    remaining: money(ceiling.value - revenueHT),
    title: "Plafond micro-entreprise",
    message: `Il reste ${eur(money(ceiling.value - revenueHT))} avant le plafond de ${eur(ceiling.value)}.`,
    sources,
  };
}

const RANK: Record<ThresholdLevel, number> = { not_applicable: -1, unknown: 0, ok: 1, watch: 2, over_base: 3, over_ceiling: 4 };
type MicroForInput = { revenueHT: number; taxRegime: string; activity?: string | null | undefined; servicesShare?: number | null | undefined; rules: FiscalRule[]; refDate: string };

/**
 * Plafond micro selon la nature de l'activité : services (83 600 €), vente (203 100 €) ou mixte
 * (CA total ≤ 203 100 € et part des prestations de services ≤ 83 600 € : la part de services est une estimation saisie par l'entreprise).
 * Sans réponse, on suit le plafond des prestations de services (cas général du BTP).
 */
export function microStatusFor({ revenueHT, taxRegime, activity, servicesShare, rules, refDate }: MicroForInput): ThresholdStatus {
  const services = ruleAt(rules, "plafond_micro_services", refDate), vente = ruleAt(rules, "plafond_micro_vente", refDate);
  if (activity === "vente") return microCeilingStatus({ revenueHT, taxRegime, ceiling: vente });
  if (activity !== "mixte") return microCeilingStatus({ revenueHT, taxRegime, ceiling: services });
  const total = microCeilingStatus({ revenueHT, taxRegime, ceiling: vente });
  if (total.level === "not_applicable") return total;
  if (servicesShare === null || servicesShare === undefined) {
    return { ...total, message: `${total.message} La part de prestations de services (plafond ${services ? eur(services.value) : "indisponible"}) n’est pas suivie : indiquez-la dans Paramètres.` };
  }
  const part = money((revenueHT * servicesShare) / 100), svc = microCeilingStatus({ revenueHT: part, taxRegime, ceiling: services });
  const worse = RANK[svc.level] > RANK[total.level] ? svc : total;
  const title = worse === svc ? "Part « prestations de services » : plafond micro (estimation)" : total.title;
  return { ...worse, title, message: `${worse.message} CA total : ${eur(revenueHT)} ; part de services estimée à ${eur(part)} (${servicesShare} %).` };
}

type VatForInput = { revenueHT: number; vatRegime: string; activity?: string | null | undefined; rules: FiscalRule[]; refDate: string };
/** Franchise de TVA : seuils des prestations de services seulement. Pour la vente ou une activité mixte, les seuils ne sont pas confirmés ici : le logiciel n'affiche pas de faux seuil. */
export function vatStatusFor({ revenueHT, vatRegime, activity, rules, refDate }: VatForInput): ThresholdStatus {
  if (vatRegime === "franchise" && (activity === "vente" || activity === "mixte")) {
    return { level: "unknown", ratio: null, reference: null, remaining: null, title: "Franchise de TVA", message: "Pour la vente de marchandises ou une activité mixte, les seuils de franchise ne sont pas suivis ici : vérifiez-les avec votre expert-comptable.", sources: [] };
  }
  return vatFranchiseStatus({ revenueHT, vatRegime, base: ruleAt(rules, "franchise_tva_services_base", refDate), ceiling: ruleAt(rules, "franchise_tva_services_majore", refDate) });
}

export type PareFeuInput = {
  collectedHT: number;
  collectedTTC: number;
  /** Taux de cotisations combiné en pourcentage (social + versement libératoire éventuel). */
  contributionRate: number;
  liberatory: boolean;
  liberatoryRate: number;
  cfeRate: number;
  safetyCushion: number;
  vatRegime: string;
  cash: number;
};

export type PareFeuLine = {
  key: string;
  label: string;
  basis: string;
  rate: number | null;
  base: number | null;
  amount: number;
  note: string;
};

export function computePareFeu(input: PareFeuInput) {
  const vlRate = input.liberatory ? input.liberatoryRate : 0;
  const socialRate = Math.max(input.contributionRate - vlRate, 0);
  const social = money((input.collectedHT * socialRate) / 100);
  const liberatory = money((input.collectedHT * vlRate) / 100);
  const contributions = money(social + liberatory);
  const vatApplies = input.vatRegime !== "franchise";
  const vat = vatApplies ? money(Math.max(input.collectedTTC - input.collectedHT, 0)) : 0;
  const cfe = money((input.collectedHT * input.cfeRate) / 100);
  const cushion = money(input.safetyCushion);
  const lines: PareFeuLine[] = [
    {
      key: "social",
      label: "Cotisations sociales URSSAF",
      basis: "CA encaissé HT",
      rate: socialRate,
      base: input.collectedHT,
      amount: social,
      note: "Retraite, maladie, invalidité, CSG/CRDS (taux saisi dans vos paramètres)",
    },
    {
      key: "liberatory",
      label: "Versement libératoire de l’impôt",
      basis: "CA encaissé HT",
      rate: vlRate,
      base: input.collectedHT,
      amount: liberatory,
      note: input.liberatory
        ? "Option active : l’impôt sur le revenu est réglé en même temps que les cotisations"
        : "Option non souscrite : impôt réglé au barème annuel",
    },
    {
      key: "vat",
      label: "TVA collectée à reverser",
      basis: "TVA encaissée",
      rate: null,
      base: input.collectedTTC,
      amount: vat,
      note: vatApplies
        ? "TVA incluse dans les encaissements, due au Trésor public"
        : "Franchise en base : aucune TVA collectée",
    },
    {
      key: "cfe",
      label: "Provision CFE",
      basis: "CA encaissé HT",
      rate: input.cfeRate,
      base: input.collectedHT,
      amount: cfe,
      note: "Lissage préventif, estimation et non montant dû",
    },
    {
      key: "cushion",
      label: "Matelas de sécurité de trésorerie",
      basis: "Montant fixe",
      rate: null,
      base: null,
      amount: cushion,
      note: "Réserve que vous vous fixez pour les chantiers",
    },
  ];
  const totalReserves = money(contributions + vat + cfe + cushion);
  const leftToLive = money(input.cash - totalReserves);
  return { lines, contributions, totalReserves, leftToLive };
}

export type YearTotals = {
  collectedHT: number;
  costs: number;
  contributions: number;
  net: number;
  billedHT: number;
};

export function sumYear(
  rows: Array<{
    billedHT: number;
    collectedHT: number;
    costs: number;
    contributions: number;
    net: number;
  }>,
): YearTotals {
  const add = (pick: (r: (typeof rows)[number]) => number) =>
    money(rows.reduce((s, r) => s + pick(r), 0));
  return {
    billedHT: add((r) => r.billedHT),
    collectedHT: add((r) => r.collectedHT),
    costs: add((r) => r.costs),
    contributions: add((r) => r.contributions),
    net: add((r) => r.net),
  };
}
