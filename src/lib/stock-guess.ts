import { STOCK_TRADES } from "./expense-validation";
/** Corps de métier probable d'un article d'après sa désignation (proposition modifiable avant validation). « Autre » si aucun mot-clé ne correspond. */
const RULES: [(typeof STOCK_TRADES)[number], RegExp][] = [
  ["Quincaillerie", /\b(vis|visserie|boulon|cheville|rondelle|ecrou|fixation|charniere|serrure|ferrure|equerre|pointe|clou|agrafe)/],
  ["Électricité", /\b(cable|fil electrique|gaine icta|gaine ico|disjoncteur|prise|interrupteur|tableau electrique|spot|luminaire|domino|wago|boite d.encastrement)/],
  ["Plomberie", /\b(tube|multicouche|per\b|cuivre|raccord|siphon|robinet|mitigeur|flexible|vanne|collecteur|evacuation|pvc|chauffe-eau|wc|lavabo|vasque|douche)/],
  ["Plâtrerie & cloisons", /\b(placo|plaque de platre|ba13|rail|montant|cloison|plaque de pl|bande a joint|isolant|laine de verre|laine de roche)/],
  ["Finitions", /\b(peinture|enduit|carrelage|faience|colle|joint|plinthe|sol stratifie|parquet|lasure|rouleau|primaire|crepi)/],
  ["Menuiserie", /\b(porte|fenetre|volet|menuiserie|huisserie|baie vitree|poignee)/],
  ["Charpente & couverture", /\b(tuile|ardoise|chevron|panne|charpente|zinc|gouttiere|liteau|faitage)/],
  ["Gros œuvre", /\b(ciment|beton|parpaing|brique|agglo|sable|gravier|mortier|ferraillage|treillis|hourdis|poutrelle|chaux|fer a beton)/],
  ["Étanchéité & façade", /\b(etancheite|membrane|bitume|ravalement|facade|hydrofuge|sika|siphon de sol)/],
  ["Thermique", /\b(chaudiere|radiateur|pompe a chaleur|plancher chauffant|thermostat|vmc|climatisation)/],
  ["VRD & terrassement", /\b(drain|regard|buse|geotextile|bordure|pave|terrassement|tout venant)/],
  ["Outillage & EPI", /\b(gant|casque|lunette|masque|outil|perceuse|disque|lame|foret|meche|echelle|harnais|chaussure de securite)/],
];
const norm = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export function guessTrade(designation: string): (typeof STOCK_TRADES)[number] {
  const t = norm(designation);
  return RULES.find(([, re]) => re.test(t))?.[0] ?? "Autre";
}
