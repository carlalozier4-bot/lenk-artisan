/** Catalogue immobilier multi-sources : règles pures (empreinte de doublon, prestige, libellés), partagées serveur / écran. */

export type Transaction = "location" | "achat";
export const PROPERTY_TYPES = [
  "appartement",
  "maison",
  "terrain",
  "local",
  "parking",
  "immeuble",
] as const;
export const TYPE_LABEL: Record<string, string> = {
  appartement: "Appartement",
  maison: "Maison",
  terrain: "Terrain",
  local: "Local",
  parking: "Parking",
  immeuble: "Immeuble",
};
export const PROCESSING = {
  nouveau: "Nouveau",
  a_etudier: "À étudier",
  contacte: "Contacté",
  rapproche: "Rapproché",
  ignore: "Ignoré",
} as const;
export type Processing = keyof typeof PROCESSING;
export const DPE_CLASSES = ["A", "B", "C", "D", "E", "F", "G"] as const;

/** Annonce telle que normalisée à partir de n'importe quel fournisseur. */
export type NormalizedListing = {
  provider: string;
  portal: string;
  externalId: string;
  providerPropertyId?: string;
  sourceUrl: string;
  transaction: Transaction;
  propertyType: string;
  title: string;
  city: string;
  postalCode: string;
  surface: number | null;
  rooms: number | null;
  dpe: string | null;
  price: number | null;
  photos: string[];
  description: string;
  advertiserType: "agence" | "particulier" | "autre";
  advertiserName: string;
  providerUpdatedAt: string;
  /** Annonce retirée chez le fournisseur. */
  expired: boolean;
};

/** Seuils « prestige » : vente à partir de 1,5 M€, loyer à partir de 5 000 € par mois. */
export const PRESTIGE_MIN: Record<Transaction, number> = { achat: 1_500_000, location: 5_000 };
export const isPrestige = (t: Transaction, price: number | null) =>
  price != null && price >= PRESTIGE_MIN[t];

/** Tolérance de surface entre deux annonces d'un même bien (les portails arrondissent différemment). */
export const SURFACE_TOLERANCE = 2;

/**
 * Empreinte de rapprochement quand le fournisseur ne donne pas d'identifiant de bien : transaction, type, code postal, nombre de pièces.
 * La surface n'y figure pas : elle se compare avec une tolérance de ±2 m² (SURFACE_TOLERANCE) parmi les biens de même empreinte,
 * ce qui évite de séparer deux annonces dont la surface tombe de part et d'autre d'une tranche.
 */
export function fingerprint(
  l: Pick<NormalizedListing, "transaction" | "propertyType" | "postalCode" | "rooms">,
) {
  return [l.transaction, l.propertyType, l.postalCode, l.rooms ?? 0].join("|");
}

/** Deux annonces décrivent le même bien : même empreinte et surfaces à ±2 m² (ou surface inconnue d'un côté). */
export function sameProperty(
  a: Pick<NormalizedListing, "transaction" | "propertyType" | "postalCode" | "rooms" | "surface">,
  b: Pick<NormalizedListing, "transaction" | "propertyType" | "postalCode" | "rooms" | "surface">,
) {
  if (fingerprint(a) !== fingerprint(b)) return false;
  if (a.surface == null || b.surface == null) return a.surface == null && b.surface == null;
  return Math.abs(a.surface - b.surface) <= SURFACE_TOLERANCE;
}

/** Identifiant d'événement pour l'idempotence : même annonce, même date de donnée, même prix, même état = même événement. */
export const eventId = (l: NormalizedListing) =>
  [l.externalId, l.providerUpdatedAt, l.price ?? "", l.expired ? "x" : "a"].join("|");

export const portalLabel = (p: string) =>
  ({
    seloger: "SeLoger",
    leboncoin: "Leboncoin",
    bienici: "Bien'ici",
    pap: "PAP",
    logicimmo: "Logic-Immo",
    orpi: "Orpi",
    figaro: "Figaro Immobilier",
  })[p] ?? p;

/** Variation du prix depuis la première observation, en %. */
export const priceChange = (first: number | null, current: number | null) =>
  first && current && first !== current ? Math.round(((current - first) / first) * 1000) / 10 : 0;
