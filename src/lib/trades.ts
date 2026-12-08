/**
 * Activités exercées par l'atelier (LENK OS Artisans & Créateurs) : liste unique pour tout le logiciel.
 * Aucune donnée n'est jamais masquée en cachette : ce qui est déjà saisi reste visible, quel que soit le métier coché.
 */
export const ALL_TRADES = "tous";
export type TradeDef = { key: string; label: string; ouvrages: string[]; stock: string[] };
export const TRADES: TradeDef[] = [
  { key: "bougies", label: "Bougies, fondants & produits parfumés", ouvrages: [], stock: [] },
  { key: "savons_cosmetiques", label: "Savons & cosmétiques artisanaux", ouvrages: [], stock: [] },
  {
    key: "parfums_interieur",
    label: "Parfums d'intérieur (diffuseurs, brumes)",
    ouvrages: [],
    stock: [],
  },
  { key: "bijoux", label: "Bijoux & accessoires", ouvrages: [], stock: [] },
  { key: "ceramique", label: "Céramique & poterie", ouvrages: [], stock: [] },
  { key: "couture_textile", label: "Couture, textile & crochet", ouvrages: [], stock: [] },
  { key: "papeterie", label: "Papeterie, illustration & impression", ouvrages: [], stock: [] },
  { key: "maroquinerie", label: "Maroquinerie & cuir", ouvrages: [], stock: [] },
  { key: "deco_bois", label: "Décoration, bois & objets", ouvrages: [], stock: [] },
  { key: "epicerie_fine", label: "Épicerie fine artisanale", ouvrages: [], stock: [] },
];
/** Toujours proposés, quel que soit le métier. */
export const COMMON_OUVRAGES = ["Divers & forfaits", "Préparation & démolition"];
export const COMMON_STOCK = ["Quincaillerie", "Outillage & EPI", "Autre"];
export const TRADE_KEYS = [ALL_TRADES, ...TRADES.map((t) => t.key)] as const;
export const tradeLabel = (key: string) =>
  key === ALL_TRADES
    ? "Plusieurs créations / toutes activités"
    : (TRADES.find((t) => t.key === key)?.label ?? key);

type Chosen = readonly string[] | null | undefined;
/** Vrai si aucun filtre ne s'applique (tous corps d'état, ou choix pas encore fait). */
export const showsAll = (chosen: Chosen) =>
  !chosen || chosen.length === 0 || chosen.includes(ALL_TRADES);
const defs = (chosen: Chosen) => TRADES.filter((t) => (chosen ?? []).includes(t.key));

/** Corps d'état d'ouvrages à proposer ; null = tous. `keep` : corps déjà utilisés par l'entreprise, jamais masqués. */
export function ouvrageCorps(chosen: Chosen, keep: Iterable<string> = []): Set<string> | null {
  if (showsAll(chosen)) return null;
  return new Set([...defs(chosen).flatMap((t) => t.ouvrages), ...COMMON_OUVRAGES, ...keep]);
}
/** Types de produits de stock à proposer ; null = tous. */
export function stockTrades(chosen: Chosen, keep: Iterable<string> = []): Set<string> | null {
  if (showsAll(chosen)) return null;
  return new Set([...defs(chosen).flatMap((t) => t.stock), ...COMMON_STOCK, ...keep]);
}
export function filterByTrades<T>(
  items: readonly T[],
  allowed: Set<string> | null,
  valueOf: (i: T) => string,
): T[] {
  return allowed ? items.filter((i) => allowed.has(valueOf(i))) : [...items];
}
/** Valide un choix reçu du navigateur : clés connues, « tous » exclusif, entre 1 et 8 métiers. */
export function normalizeTrades(input: readonly string[]): string[] | null {
  const uniq = [...new Set(input)];
  if (!uniq.length || uniq.some((k) => !(TRADE_KEYS as readonly string[]).includes(k))) return null;
  if (uniq.includes(ALL_TRADES)) return [ALL_TRADES];
  return uniq.length <= 8 ? uniq : null;
}
