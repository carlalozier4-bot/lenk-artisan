/**
 * Livre des recettes et registre des achats : règles pures (aucun accès réseau).
 * Les écritures ne sont jamais modifiées ni supprimées : une erreur se corrige par une annulation motivée.
 */
export const PAYMENT_MODES = ["virement", "prelevement", "carte", "cheque", "especes", "autre"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];
export const MODE_LABEL: Record<PaymentMode, string> = { virement: "Virement", prelevement: "Prélèvement", carte: "Carte", cheque: "Chèque", especes: "Espèces", autre: "Autre" };
export type LedgerKind = "recette" | "achat";

export type LedgerEntry = {
  id: string; seq: number; kind: LedgerKind; entryType: "ecriture" | "annulation"; bookedOn: string; label: string; counterparty: string;
  amountTtc: number; paymentMode: PaymentMode | ""; reference: string; source: "releve_ia" | "manuel"; statementId: string | null;
  correctionOf: string | null; reason: string; createdAt: string; hash: string;
  /** Numéro de l'écriture annulée (pour une annulation) ou de l'annulation (pour une écriture annulée). */
  correctionSeq: number | null; annulledBySeq: number | null; statementStatus: string | null;
  /** Catégorie (poste) : choisie à la main, sinon proposée par l'analyse IA du relevé ; vide si non classée. */
  post: string; postSource: "" | "ia" | "manuel";
  /** « Rapprochée avec la facture F-… », « avec la dépense … » ou « À rapprocher » (vide pour une annulation ou une saisie manuelle). */
  matchLabel?: string;
};

export const round2 = (n: number) => Math.round(n * 100) / 100;
/** Montant signé : une annulation vient en déduction. */
export const signed = (e: Pick<LedgerEntry, "entryType" | "amountTtc">) => (e.entryType === "annulation" ? -e.amountTtc : e.amountTtc);

export function netTotal(entries: LedgerEntry[], kind: LedgerKind) {
  return round2(entries.filter((e) => e.kind === kind).reduce((s, e) => s + signed(e), 0));
}

/** Totaux par trimestre civil de l'année donnée (une annulation compte à sa propre date). */
export function quarterly(entries: LedgerEntry[], year: number) {
  return [1, 2, 3, 4].map((q) => {
    const inQ = entries.filter((e) => e.bookedOn.startsWith(`${year}-`) && Math.ceil(Number(e.bookedOn.slice(5, 7)) / 3) === q);
    return { quarter: q, recettes: netTotal(inQ, "recette"), achats: netTotal(inQ, "achat") };
  });
}

export type RawLine = { date?: unknown; label?: unknown; amount?: unknown; mode?: unknown };
export type StatementLine = { date: string; label: string; amount: number; mode: PaymentMode };

/** Valide une ligne lue par l'IA : date réelle et non future, libellé, montant non nul. Sinon null (la ligne est comptée comme écartée). */
export function normalizeLine(raw: RawLine, today: string): StatementLine | null {
  const date = typeof raw.date === "string" ? raw.date.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || date > today) return null;
  const label = typeof raw.label === "string" ? raw.label.replace(/\s+/g, " ").trim().slice(0, 300) : "";
  const amount = typeof raw.amount === "number" ? round2(raw.amount) : NaN;
  if (!label || !Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 100_000_000) return null;
  const mode = PAYMENT_MODES.find((m) => m === raw.mode) ?? "autre";
  return { date, label, amount, mode };
}

/** Rang d'une ligne parmi les lignes identiques (même date, libellé, montant) : sert à reconnaître la même opération sur deux relevés qui se chevauchent. */
export function occurrenceKeys(lines: StatementLine[]) {
  const seen = new Map<string, number>();
  return lines.map((l) => {
    const base = `${l.date}|${l.label.toLowerCase()}|${l.amount.toFixed(2)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return `${base}|${n}`;
  });
}

/** Contrôle : ancien solde + total des lignes = nouveau solde. */
export function balanceCheck(opening: number | null, closing: number | null, linesSum: number, skipped: number) {
  if (opening === null || closing === null) return { status: "a_controler" as const, diff: null };
  const diff = round2(opening + linesSum - closing);
  return { status: Math.abs(diff) < 0.005 && skipped === 0 ? ("controle_ok" as const) : ("a_controler" as const), diff };
}

const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
/** Export tableur (séparateur « ; », accents conservés pour Excel). */
export function ledgerCsv(entries: LedgerEntry[], kind: LedgerKind, year: number, meta: { company: string; siret: string; ok: boolean; count: number; lastHash: string; recettesLabel?: string }) {
  const rows = entries.filter((e) => e.kind === kind);
  const head = [`${kind === "recette" ? meta.recettesLabel ?? "Livre des recettes" : "Registre des achats"} ${year}`, meta.company, meta.siret ? `SIRET ${meta.siret}` : ""].filter(Boolean).join(" - ");
  const lines = [
    q(head),
    q(`Intégrité de la chaîne : ${meta.ok ? "vérifiée" : "ANOMALIE DÉTECTÉE"} - ${meta.count} écritures - dernière empreinte ${meta.lastHash}`),
    ["N°", "Date", "Libellé", "Tiers", "Mode", "Référence", "Catégorie", "Montant TTC", "Type", "Annule l'écriture n°", "Motif", "Origine", "Empreinte"].map(q).join(";"),
    ...rows.map((e) => [e.seq, e.bookedOn, e.label, e.counterparty, e.paymentMode ? MODE_LABEL[e.paymentMode] : "", e.reference, e.post, signed(e).toFixed(2).replace(".", ","), e.entryType === "annulation" ? "Annulation" : "Écriture", e.correctionSeq ?? "", e.reason, e.source === "releve_ia" ? "Relevé lu par IA" : "Saisie manuelle", e.hash.slice(0, 16)].map(q).join(";")),
    ["", "", "", "", "", "", "Total net", netTotal(rows, kind).toFixed(2).replace(".", ",")].map(q).join(";"),
  ];
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** Totaux nets par catégorie pour un sens (recette ou achat) ; « Non classé » pour les lignes sans catégorie. */
export function totalsByCategory(entries: LedgerEntry[], kind: LedgerKind) {
  const m = new Map<string, { post: string; total: number; count: number }>();
  for (const e of entries) {
    if (e.kind !== kind || (e.entryType === "ecriture" && e.annulledBySeq !== null)) continue;
    const post = e.post || "Non classé", c = m.get(post) ?? { post, total: 0, count: 0 };
    c.total = round2(c.total + signed(e)); if (e.entryType === "ecriture") c.count += 1; m.set(post, c);
  }
  return [...m.values()].sort((a, b) => (a.post === "Non classé" ? -1 : b.post === "Non classé" ? 1 : b.total - a.total));
}
