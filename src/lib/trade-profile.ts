import { TRADES } from "./trades";

/** Fiche détaillée d'un corps d'état : règles pures (visibilité des champs selon le statut, calculs, contrôles). */
export const PRICING_UNITS = [
  { value: "heure", label: "Heure", short: "h" }, { value: "jour", label: "Jour", short: "j" },
  { value: "m2", label: "Mètre carré", short: "m²" }, { value: "ml", label: "Mètre linéaire", short: "ml" },
  { value: "m3", label: "Mètre cube", short: "m³" }, { value: "unite", label: "Unité / pièce", short: "u" },
  { value: "forfait", label: "Forfait", short: "forfait" },
] as const;
export type PricingUnit = (typeof PRICING_UNITS)[number]["value"];
export const unitShort = (u: string) => PRICING_UNITS.find((x) => x.value === u)?.short ?? u;

export const VAT_CHOICES = [
  { value: "", label: "Taux de l'entreprise (par défaut)" },
  { value: "20", label: "20 % (taux normal)" },
  { value: "10", label: "10 % (travaux d'amélioration, logement de plus de 2 ans)" },
  { value: "5.5", label: "5,5 % (travaux d'amélioration énergétique, logement de plus de 2 ans)" },
  { value: "0", label: "0 % (exonération)" },
] as const;

export const DECENNALE_CHOICES = [
  { value: "oui", label: "Oui, cette activité figure dans mon attestation" },
  { value: "a_verifier", label: "À vérifier avec mon assureur" },
  { value: "non", label: "Non, elle n'y figure pas" },
  { value: "na", label: "Non concerné (pas de travaux de construction)" },
] as const;

export type RegimeKind = "micro" | "ei" | "societe";
export const regimeKind = (taxRegime: string | null | undefined): RegimeKind =>
  String(taxRegime ?? "").startsWith("micro") ? "micro" : taxRegime === "ei_reel" ? "ei" : "societe";

export type TradeProfile = {
  tradeKey: string; name: string; code: string; description: string; notes: string;
  pricingUnit: PricingUnit; sellRateHt: number; costRateHt: number; overheadPct: number; targetMarginPct: number;
  budgetHt: number; budgetMaterialsHt: number; budgetLabourHt: number; budgetSubcontractHt: number; budgetHours: number; revenueTargetHt: number;
  vatRate: number | null; reverseCharge: boolean; subcontractSharePct: number; suppliesSharePct: number;
  microCategory: "" | "services" | "vente"; decennaleCovered: "oui" | "non" | "a_verifier" | "na"; qualification: string; revenueAccount: string; leadEmployeeId: string | null;
};

/** Valeurs proposées quand on choisit un métier du catalogue (modifiables ensuite). */
const DEFAULT_UNIT: Record<string, PricingUnit> = {
  gros_oeuvre: "m2", terrassement: "m3", charpente_couverture: "m2", menuiserie: "unite", platrerie_isolation: "m2", plomberie: "heure",
  electricite: "heure", cvc: "unite", serrurerie: "unite", carrelage: "m2", peinture: "m2", exterieur: "m2", demolition: "forfait",
};
export function defaultsForTrade(key: string): Partial<TradeProfile> {
  const t = TRADES.find((x) => x.key === key);
  if (!t) return { tradeKey: "" };
  return { tradeKey: key, name: t.label, pricingUnit: DEFAULT_UNIT[key] ?? "heure", decennaleCovered: "a_verifier" };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
/** Prix de vente HT conseillé : coût de revient × (1 + frais généraux) ÷ (1 − taux de marque). */
export function suggestedSellRate(costRate: number, overheadPct: number, marginPct: number): number | null {
  if (!(costRate > 0) || marginPct < 0 || marginPct >= 100) return null;
  return r2((costRate * (1 + overheadPct / 100)) / (1 - marginPct / 100));
}
/** Taux de marque obtenu avec un prix de vente donné, en % du prix de vente (négatif = vente à perte). */
export function achievedMargin(sellRate: number, costRate: number, overheadPct: number): number | null {
  if (!(sellRate > 0) || !(costRate > 0)) return null;
  return r2(((sellRate - costRate * (1 + overheadPct / 100)) / sellRate) * 100);
}
/** Budget de coûts total : somme du détail si renseigné, sinon le total saisi. */
export const budgetTotal = (t: Pick<TradeProfile, "budgetHt" | "budgetMaterialsHt" | "budgetLabourHt" | "budgetSubcontractHt">) => {
  const detail = t.budgetMaterialsHt + t.budgetLabourHt + t.budgetSubcontractHt;
  return detail > 0 ? r2(detail) : t.budgetHt;
};

/** Champs applicables selon le statut de l'entreprise. */
export function visibleFields(kind: RegimeKind, franchise: boolean) {
  return {
    microCategory: kind === "micro",
    vat: !franchise,
    reverseCharge: !franchise,
    overhead: kind !== "micro",
    revenueAccount: kind !== "micro",
    suppliesShare: true,
  };
}

/** Erreurs bloquantes. */
export function tradeErrors(kind: RegimeKind, franchise: boolean, t: TradeProfile): string[] {
  const out: string[] = [];
  if (!t.name.trim()) out.push("Indiquez le nom du corps d'état.");
  if (kind === "micro" && !t.microCategory) out.push("Micro-entreprise : indiquez si ce corps d'état relève de prestations de services ou de ventes de marchandises.");
  if (franchise && (t.vatRate !== null || t.reverseCharge)) out.push("Votre entreprise est en franchise en base de TVA : aucun taux de TVA ni autoliquidation ne s'applique.");
  if (t.reverseCharge && t.vatRate !== null) out.push("Autoliquidation : la TVA est due par l'entreprise principale, ne choisissez pas de taux ici.");
  if (t.revenueAccount && !/^7\d{2,7}$/.test(t.revenueAccount)) out.push("Le compte de produits doit être un compte de classe 7 (ex. 706000).");
  if (t.targetMarginPct < 0 || t.targetMarginPct >= 100) out.push("Le taux de marque doit être compris entre 0 et 100 %.");
  return out;
}

/** Points d'attention non bloquants. */
export function tradeWarnings(kind: RegimeKind, t: TradeProfile): string[] {
  const out: string[] = [];
  if (t.decennaleCovered === "non") out.push("Cette activité ne figure pas dans votre attestation d'assurance décennale : faites-la ajouter avant de réaliser ce type de travaux.");
  else if (t.decennaleCovered === "a_verifier") out.push("Vérifiez que cette activité figure bien dans les activités garanties de votre attestation décennale.");
  const margin = achievedMargin(t.sellRateHt, t.costRateHt, kind === "micro" ? 0 : t.overheadPct);
  if (margin !== null && margin < 0) out.push("Le prix de vente est inférieur au coût de revient : ce corps d'état serait vendu à perte.");
  else if (margin !== null && t.targetMarginPct > 0 && margin < t.targetMarginPct) out.push(`Avec ce prix de vente, le taux de marque est de ${margin.toLocaleString("fr-FR")} % : en dessous de votre objectif (${t.targetMarginPct} %).`);
  if (t.subcontractSharePct > 0 && t.budgetSubcontractHt === 0) out.push("Vous indiquez de la sous-traitance sans budget de sous-traitance : complétez-le pour suivre le coût.");
  return out;
}
