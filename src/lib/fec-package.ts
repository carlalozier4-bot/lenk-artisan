import { FEC_HEADERS, buildFec, fecRecords, round2, type AccRow, type FecReport } from "./accounting";
import { buildXlsx } from "./xlsx-lite";
import { buildZip, type ZipFile } from "./zip";

const enc = new TextEncoder();
const num = (s: string) => Number(s.replace(",", ".")) || 0;
/** Neutralise les formules (=, +, @, -) dans les cellules texte d'un CSV ouvert sous Excel. */
const safeText = (s: string) => (/^[=+@]/.test(s) || (/^-/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) ? `'${s}` : s);
const csvCell = (s: string) => (/[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const csv = (head: string[], rows: string[][], textCols: Set<number>) => "﻿" + [head, ...rows.map((r) => r.map((v, i) => (textCols.has(i) ? safeText(v) : v)))].map((r) => r.map(csvCell).join(";")).join("\r\n") + "\r\n";
const AMOUNT_COLS = [11, 12];

/** Dossier FEC pour l'expert-comptable : le fichier réglementaire (.txt), le même contenu en CSV et en Excel, la balance et une notice. */
export function buildFecPackage(o: { rows: AccRow[]; balance: { account: string; label: string; debit: number; credit: number }[]; report: FecReport; siren: string; company: string; year: number }): { zip: Uint8Array; fileName: string; files: string[] } {
  const fec = buildFec(o.rows, { siren: o.siren, year: o.year }), recs = fecRecords(o.rows);
  const text = new Set(FEC_HEADERS.map((_, i) => i).filter((i) => !AMOUNT_COLS.includes(i)));
  const debit = round2(recs.reduce((s, r) => s + num(r[11]!), 0)), credit = round2(recs.reduce((s, r) => s + num(r[12]!), 0));
  const eurFr = (n: number) => n.toFixed(2).replace(".", ",");
  const balRows = o.balance.map((b) => [b.account, b.label, eurFr(b.debit), eurFr(b.credit), eurFr(round2(b.debit - b.credit))]);
  const base = `FEC_${o.year}`;
  const readme = [
    `DOSSIER FEC ${o.year} - ${o.company}`, `SIREN : ${o.siren.replace(/\D/g, "").slice(0, 9)}`, `Exercice clos le 31/12/${o.year}`, "",
    `${new Set(recs.map((r) => r[2])).size} écritures, ${recs.length} lignes. Total débit ${eurFr(debit)} € / total crédit ${eurFr(credit)} € ${debit === credit ? "(équilibré)" : "(DÉSÉQUILIBRÉ : à vérifier)"}.`, "",
    "Le même contenu est fourni sous trois formes :", "",
    `1. ${fec.fileName}`, "   Le FEC réglementaire (art. A47 A-1 du LPF) : texte, séparateur tabulation, dates AAAAMMJJ, montants à virgule.",
    "   C'est ce fichier qu'on importe dans les logiciels comptables (Sage, Cegid, ACD, EBP, Quadra, Ciel...) ou qu'on remet à l'administration.", "",
    `2. ${base}.csv`, "   Même FEC en CSV (séparateur point-virgule, UTF-8) : s'ouvre directement dans Excel, LibreOffice ou un outil d'analyse.", "",
    `3. ${base}.xlsx`, "   Classeur Excel : feuille « FEC » (débit et crédit en nombres, filtres prêts), feuille « Balance », feuille « Contrôles ».", "",
    `4. balance_generale_${o.year}.csv`, "   Balance générale par compte (débit, crédit, solde).", "",
    "Avant tout dépôt à l'administration, contrôlez le fichier .txt avec l'outil « Test Compta Démat » de la DGFiP.",
    "Écritures générées par LENK OS à partir des factures, dépenses et relevés : la validation finale, les écritures de clôture (amortissements, provisions, stocks), l'impôt sur les sociétés et la liasse fiscale restent à l'expert-comptable.",
    ...(o.report.warnings.length ? ["", "Points d'attention :", ...o.report.warnings.map((w) => `- ${w}`)] : []),
  ].join("\r\n") + "\r\n";
  const xlsx = buildXlsx([
    { name: "FEC", header: FEC_HEADERS, rows: recs.map((r) => r.map((v, i) => (AMOUNT_COLS.includes(i) ? num(v) : v))), widths: [10, 24, 11, 12, 11, 30, 12, 24, 14, 12, 40, 12, 12, 10, 10, 12, 12, 8] },
    { name: "Balance", header: ["Compte", "Libellé", "Débit", "Crédit", "Solde (D-C)"], rows: o.balance.map((b) => [b.account, b.label, b.debit, b.credit, round2(b.debit - b.credit)]), widths: [12, 44, 14, 14, 14] },
    { name: "Contrôles", header: ["Type", "Message"], rows: [["Total", `Débit ${eurFr(debit)} € / crédit ${eurFr(credit)} €`], ...o.report.errors.map((m) => ["Erreur", m]), ...o.report.warnings.map((m) => ["Attention", m]), ...(o.report.errors.length + o.report.warnings.length === 0 ? [["OK", "Aucune anomalie détectée par LENK OS"]] : [])], widths: [12, 110] },
  ]);
  const f = (name: string, data: Uint8Array | string): ZipFile => ({ name, data: typeof data === "string" ? enc.encode(data) : data });
  const files = [f("LISEZMOI.txt", readme), f(fec.fileName, fec.text), f(`${base}.csv`, csv(FEC_HEADERS, recs, text)), f(`${base}.xlsx`, xlsx), f(`balance_generale_${o.year}.csv`, csv(["Compte", "Libellé", "Débit", "Crédit", "Solde (D-C)"], balRows, new Set([0, 1])))];
  return { zip: buildZip(files), fileName: `dossier-FEC-${o.year}.zip`, files: files.map((x) => x.name) };
}
