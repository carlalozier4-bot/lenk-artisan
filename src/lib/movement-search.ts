/** Recherche d'un mouvement : sans accents ni majuscules, tous les mots saisis doivent se retrouver (libellé, compte, date, montant, numéro…). */
const fold = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("fr");
type Field = string | number | null | undefined;

/** Écritures possibles d'un montant (1234.5 → « 1234,50 », « 1234.50 », « 1 234,50 »). */
function amountForms(n: number): string[] {
  const abs = Math.abs(n), fixed = abs.toFixed(2), [int = "", dec = ""] = fixed.split(".");
  const spaced = int.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const trimmed = dec === "00" ? [int] : dec.endsWith("0") ? [`${int},${dec.slice(0, 1)}`, `${int}.${dec.slice(0, 1)}`] : [];
  return [`${int},${dec}`, `${int}.${dec}`, `${spaced},${dec}`, ...trimmed];
}
const isoToFr = (v: string) => (/^\d{4}-\d{2}-\d{2}/.test(v) ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : "");

export function movementMatches(fields: Field[], query: string): boolean {
  const tokens = fold(query).split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;
  const text = fold(fields.flatMap((f) => (typeof f === "number" ? [String(f), ...amountForms(f)] : typeof f === "string" ? [f, isoToFr(f)] : [])).join(" | "));
  return tokens.every((t) => text.includes(t.replace(/^(\d+)\s(\d{3})/, "$1 $2")));
}
