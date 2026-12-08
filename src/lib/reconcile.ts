/**
 * Rapprochement bancaire : propose, pour chaque mouvement du relevé, la facture client (encaissement) ou la dépense fournisseur (paiement) correspondante.
 * Règles pures, sans accès réseau. Le code vérifie toujours le montant et le sens ; l'IA ne fait que proposer des candidats (jamais validés d'office).
 */
const fold = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("fr");
const alnum = (v: string) => fold(v).replace(/[^a-z0-9]/g, "");
const round2 = (n: number) => Math.round(n * 100) / 100;
const STOP = new Set(["sarl", "sas", "sasu", "eurl", "societe", "ets", "monsieur", "madame", "mme", "batiment", "batiments", "entreprise", "groupe", "france", "lyon", "paris", "test", "facture", "virement", "paiement", "cheque", "prelevement", "carte"]);

export type RTx = { id: string; date: string; label: string; amount: number };
export type ROpen = { id: string; kind: "invoice" | "expense"; ref: string; party: string; label: string; date: string; remaining: number };
export type Suggestion = { transactionId: string; kind: "invoice" | "expense"; targetId: string; ref: string; party: string; amount: number; score: number; reasons: string[]; sure: boolean; source: "regles" | "ia" };

const days = (a: string, b: string) => (Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000;
const partyTokens = (party: string) => fold(party).split(/[^a-z0-9]+/).filter((t) => t.length >= 4 && !STOP.has(t) && !/^\d+$/.test(t));

function scorePair(tx: RTx, o: ROpen): { score: number; reasons: string[]; number: boolean; exact: boolean } | null {
  const amt = round2(Math.abs(tx.amount));
  if (amt <= 0 || amt > round2(o.remaining) + 0.01) return null;
  const label = alnum(tx.label), exact = Math.abs(o.remaining - amt) <= 0.01, reasons: string[] = [];
  let score = 0;
  if (exact) { score += 50; reasons.push("montant identique"); }
  const refA = alnum(o.ref), lastDigits = (o.ref.match(/\d{3,}/g) ?? []).pop() ?? "";
  const number = refA.length >= 4 && label.includes(refA);
  if (number) { score += 40; reasons.push(`numéro ${o.ref} dans le libellé`); }
  else if (lastDigits.length >= 4 && label.includes(lastDigits)) { score += 25; reasons.push(`n° ${lastDigits} dans le libellé`); }
  if (partyTokens(o.party).some((t) => label.includes(t))) { score += 25; reasons.push(`nom « ${o.party} » dans le libellé`); }
  const gap = days(tx.date, o.date), window = o.kind === "invoice" ? 180 : 90;
  if (gap >= -2 && gap <= window) { score += 10; reasons.push("date cohérente"); }
  if (!exact) { if (!(number || reasons.some((r) => r.startsWith("n°")))) return null; reasons.push("règlement partiel"); score += 25; }
  return { score, reasons, number, exact };
}

/** Propose un rapprochement par mouvement (le meilleur candidat, sans réutiliser deux fois le solde d'une même pièce). Seuil : 75 points. */
export function suggestMatches(txs: readonly RTx[], open: readonly ROpen[], threshold = 75): Suggestion[] {
  const pairs: { tx: RTx; o: ROpen; s: NonNullable<ReturnType<typeof scorePair>> }[] = [];
  for (const tx of txs) for (const o of open) {
    if ((tx.amount > 0 && o.kind !== "invoice") || (tx.amount < 0 && o.kind !== "expense")) continue;
    const s = scorePair(tx, o); if (s && s.score >= threshold) pairs.push({ tx, o, s });
  }
  pairs.sort((a, b) => b.s.score - a.s.score || a.tx.date.localeCompare(b.tx.date));
  const used = new Set<string>(), left = new Map(open.map((o) => [o.id, o.remaining])), out: Suggestion[] = [];
  for (const p of pairs) {
    if (used.has(p.tx.id)) continue;
    const amt = round2(Math.abs(p.tx.amount)), rem = left.get(p.o.id) ?? 0;
    if (amt > rem + 0.01) continue;
    const rivals = pairs.filter((q) => q.tx.id === p.tx.id && q.o.id !== p.o.id).map((q) => q.s.score), runnerUp = rivals.length ? Math.max(...rivals) : 0;
    used.add(p.tx.id); left.set(p.o.id, round2(rem - amt));
    out.push({ transactionId: p.tx.id, kind: p.o.kind, targetId: p.o.id, ref: p.o.ref, party: p.o.party, amount: amt, score: p.s.score, reasons: p.s.reasons, sure: p.s.exact && p.s.number && p.s.score - runnerUp >= 20, source: "regles" });
  }
  return out;
}

/** Contrôle d'une proposition de l'IA : même sens, solde suffisant. Jamais « sûre ». */
export function verifyAiSuggestion(tx: RTx, o: ROpen | undefined): Suggestion | null {
  if (!o || (tx.amount > 0) !== (o.kind === "invoice")) return null;
  const amt = round2(Math.abs(tx.amount));
  if (amt <= 0 || amt > round2(o.remaining) + 0.01) return null;
  return { transactionId: tx.id, kind: o.kind, targetId: o.id, ref: o.ref, party: o.party, amount: amt, score: 0, reasons: ["proposition de l’assistant : à vérifier"], sure: false, source: "ia" };
}
