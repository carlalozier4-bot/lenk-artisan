import { rgb } from "pdf-lib";
import { MODE_LABEL, ledgerCsv, netTotal, round2, signed, type LedgerEntry } from "./ledger";
import { eurPdf } from "./documents";
import { buildLedgerPDF } from "./ledger-export";
import { PackDoc, tablePdf } from "./pack-pdf";
import type { PostTotal } from "./account-analysis";
import type { PackCompany, PackExpense, PackInvoice } from "./accountant-pack.functions";

export type PackStatement = { id: string; fileName: string; bank: string; periodStart: string | null; periodEnd: string | null; opening: number | null; closing: number | null; diff: number | null; lines: number; skipped: number; duplicates: number; pageCount: number; status: string; createdAt: string; confirmedAt: string | null };
export type PackBank = { accounts: { id: string; name: string; opening_date: string; opening_balance: number | string }[]; transactions: { id: string; account_id: string; booked_on: string; label: string; amount_ttc: number | string; external_key: string }[]; matches: { id?: string; transaction_id: string; invoice_id: string | null; expense_id: string | null; amount_ttc: number | string; corrects_id: string | null }[] };
export type PackInput = {
  year: number; generatedAt: string; company: PackCompany; entries: LedgerEntry[]; statements: PackStatement[];
  integrity: { ok: boolean; brokenSeq: number | null; count: number; lastHash: string };
  invoices: PackInvoice[]; expenses: PackExpense[]; bank: PackBank; analyses: { statementId: string; categories: PostTotal[] }[];
};
export type Check = { label: string; ok: boolean; detail: string };

const effectiveMatches = <T extends { id?: string; corrects_id: string | null }>(ms: T[]) => { const done = new Set(ms.map((m) => m.corrects_id).filter((v): v is string => Boolean(v))); return ms.filter((m) => !m.corrects_id && !(m.id && done.has(m.id))); };
const fr = (n: number) => n.toFixed(2).replace(".", ",");
const fdate = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");
const q = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const csv = (head: string[], rows: (string | number | null | undefined)[][]) => `﻿${[head.map(q).join(";"), ...rows.map((r) => r.map(q).join(";"))].join("\r\n")}\r\n`;
const STATUS: Record<string, string> = { controle_ok: "Soldes concordants", confirme: "Confirmé par le dirigeant", a_controler: "À contrôler", en_lecture: "Lecture non terminée" };

/** Écart entre le solde final d'un relevé et le solde initial du suivant (relevés triés par période). */
export function continuity(statements: PackStatement[]) {
  const s = statements.filter((x) => x.periodStart && x.status !== "en_lecture").sort((a, b) => (a.periodStart! < b.periodStart! ? -1 : 1));
  const gaps: { from: string; to: string; diff: number }[] = [];
  for (let i = 1; i < s.length; i++) {
    const prev = s[i - 1]!, cur = s[i]!;
    if (prev.closing === null || cur.opening === null) continue;
    const diff = round2(cur.opening - prev.closing);
    if (Math.abs(diff) >= 0.005) gaps.push({ from: prev.fileName || fdate(prev.periodEnd), to: cur.fileName || fdate(cur.periodStart), diff });
  }
  return gaps;
}

export function computeModel(i: PackInput) {
  const rec = netTotal(i.entries, "recette"), ach = netTotal(i.entries, "achat");
  const invs = i.invoices.filter((v) => v.status !== "Brouillon");
  const billedHt = round2(invs.reduce((s, v) => s + v.totalHt, 0)), billedVat = round2(invs.reduce((s, v) => s + v.vat, 0)), billedTtc = round2(invs.reduce((s, v) => s + v.totalTtc, 0));
  const expHt = round2(i.expenses.reduce((s, e) => s + e.amountHt, 0)), expTtc = round2(i.expenses.reduce((s, e) => s + e.amountTtc, 0));
  const expVat = round2(expTtc - expHt);
  const eff = effectiveMatches(i.bank.matches);
  const matched = new Set(eff.map((m) => m.transaction_id));
  const tx = i.bank.transactions.filter((t) => t.booked_on.startsWith(String(i.year)));
  const unmatched = tx.filter((t) => !matched.has(t.id));
  const credits = round2(tx.filter((t) => Number(t.amount_ttc) > 0).reduce((s, t) => s + Number(t.amount_ttc), 0)), debits = round2(tx.filter((t) => Number(t.amount_ttc) < 0).reduce((s, t) => s - Number(t.amount_ttc), 0));
  const fromStatements = i.bank.transactions.filter((t) => t.external_key.startsWith("releve:")).length;
  const linesRead = i.statements.reduce((s, x) => s + x.lines, 0);
  const gaps = continuity(i.statements);
  const incomplete = i.statements.filter((s) => s.status === "en_lecture"), toCheck = i.statements.filter((s) => s.status === "a_controler");
  const cancels = i.entries.filter((e) => e.entryType === "annulation");
  const noDoc = i.expenses.filter((e) => !e.hasDocument).length;
  const unpaid = invs.filter((v) => v.status === "Émise" && v.kind !== "Avoir");
  const checks: Check[] = [
    { label: "Chaîne du livre intacte (écritures non modifiées)", ok: i.integrity.ok, detail: i.integrity.ok ? `${i.integrity.count} écritures vérifiées, dernière empreinte ${i.integrity.lastHash.slice(0, 16)}` : `Rupture à l'écriture n° ${i.integrity.brokenSeq}` },
    { label: "Tous les relevés importés sont lus en entier", ok: incomplete.length === 0, detail: incomplete.length ? `${incomplete.length} relevé(s) à reprendre : ${incomplete.map((s) => s.fileName).join(", ")}` : `${i.statements.length} relevé(s)` },
    { label: "Soldes de chaque relevé concordants avec ses opérations", ok: toCheck.length === 0, detail: toCheck.length ? `${toCheck.length} relevé(s) à contrôler : ${toCheck.map((s) => `${s.fileName} (écart ${s.diff === null ? "solde absent" : fr(s.diff) + " €"})`).join(", ")}` : "Aucun écart" },
    { label: "Continuité des soldes d'un relevé au suivant", ok: gaps.length === 0, detail: gaps.length ? gaps.map((g) => `${g.from} → ${g.to} : ${fr(g.diff)} €`).join(" ; ") + " (mouvements manquants ou relevé non importé)" : "Aucune rupture" },
    { label: "Journal bancaire = lignes lues sur les relevés", ok: fromStatements === linesRead, detail: `${fromStatements} mouvements au journal pour ${linesRead} lignes lues` },
    { label: "Mouvements bancaires rapprochés d'une facture ou d'une dépense", ok: unmatched.length === 0, detail: unmatched.length ? `${unmatched.length} mouvement(s) non rapproché(s) sur ${tx.length}` : `${tx.length} mouvement(s), tous rapprochés` },
    { label: "Dépenses saisies avec justificatif", ok: noDoc === 0, detail: noDoc ? `${noDoc} dépense(s) sans pièce jointe` : `${i.expenses.length} dépense(s)` },
    { label: "Factures émises payées", ok: unpaid.length === 0, detail: unpaid.length ? `${unpaid.length} facture(s) non soldée(s) pour ${fr(unpaid.reduce((s, v) => s + v.totalTtc, 0))} € TTC` : "Aucune facture en attente" },
  ];
  return { rec, ach, billedHt, billedVat, billedTtc, expHt, expTtc, expVat, credits, debits, matchedCount: matched.size, txCount: tx.length, unmatched, gaps, cancels, checks, noDoc, unpaid };
}

export function buildCsvFiles(i: PackInput) {
  const year = i.year, meta = { company: i.company.name, siret: i.company.siret, ok: i.integrity.ok, count: i.integrity.count, lastHash: i.integrity.lastHash };
  const matched = new Set(effectiveMatches(i.bank.matches).map((m) => m.transaction_id));
  const stName = new Map(i.statements.map((s) => [s.id, s.fileName]));
  const acc = new Map(i.bank.accounts.map((a) => [a.id, a.name]));
  const cat = new Map<string, PostTotal>();
  for (const a of i.analyses) for (const c of a.categories) { const k = `${c.kind}|${c.name}`, cur = cat.get(k) ?? { ...c, total: 0, count: 0 }; cur.total = round2(cur.total + c.total); cur.count += c.count; cat.set(k, cur); }
  return [
    { name: `01_livre_des_recettes_${year}.csv`, text: ledgerCsv(i.entries, "recette", year, meta) },
    { name: `02_registre_des_achats_${year}.csv`, text: ledgerCsv(i.entries, "achat", year, meta) },
    { name: `03_journal_bancaire_${year}.csv`, text: csv(["Compte", "Date", "Libellé", "Montant (+ encaissement / - paiement)", "Rapproché", "Origine"], i.bank.transactions.filter((t) => t.booked_on.startsWith(String(year))).sort((a, b) => (a.booked_on < b.booked_on ? -1 : 1)).map((t) => [acc.get(t.account_id) ?? "", t.booked_on, t.label, fr(Number(t.amount_ttc)), matched.has(t.id) ? "Oui" : "Non", t.external_key.startsWith("releve:") ? "Relevé importé" : "Saisie ou import tableur"])) },
    { name: `04_releves_bancaires_${year}.csv`, text: csv(["Fichier", "Banque", "Début", "Fin", "Solde initial", "Solde final", "Écart de contrôle", "Lignes lues", "Lignes illisibles", "Doublons écartés", "État", "Importé le", "Confirmé le"], i.statements.map((s) => [s.fileName, s.bank, s.periodStart, s.periodEnd, s.opening === null ? "" : fr(s.opening), s.closing === null ? "" : fr(s.closing), s.diff === null ? "" : fr(s.diff), s.lines, s.skipped, s.duplicates, STATUS[s.status] ?? s.status, s.createdAt.slice(0, 10), s.confirmedAt?.slice(0, 10) ?? ""])) },
    { name: `05_factures_emises_${year}.csv`, text: csv(["N°", "Date", "Échéance", "Client", "Objet", "Type", "État", "Total HT", "TVA", "Total TTC"], i.invoices.map((v) => [v.number, v.issueDate, v.dueDate, v.client, v.name, v.kind === "Avoir" || v.creditFor ? "Avoir" : v.kind, v.status, fr(v.totalHt), fr(v.vat), fr(v.totalTtc)])) },
    { name: `06_depenses_saisies_${year}.csv`, text: csv(["Date", "Fournisseur", "Désignation", "Catégorie", "HT", "Taux TVA", "TTC", "Justificatif joint"], i.expenses.map((e) => [e.spentOn, e.supplier, e.name, e.category, fr(e.amountHt), e.tvaRate, fr(e.amountTtc), e.hasDocument ? "Oui" : "Non"])) },
    { name: `07_depenses_et_encaissements_par_poste_${year}.csv`, text: csv(["Sens", "Poste", "Lignes", "Total TTC"], [...cat.values()].sort((a, b) => b.total - a.total).map((c) => [c.kind === "achat" ? "Dépense" : "Encaissement", c.name, c.count, fr(c.total)])) },
  ];
}

const TAX: Record<string, string> = { societe_is: "Société à l'IS", micro_acre: "Micro-entreprise (ACRE)", micro_classique: "Micro-entreprise" };

export async function buildPackPdf(i: PackInput) {
  const m = computeModel(i), c = i.company;
  const d = await PackDoc.create(`${c.name} - Dossier expert-comptable ${i.year}`, false);
  d.banner("Dossier expert-comptable", `${c.name} · exercice ${i.year} · généré le ${new Date(i.generatedAt).toLocaleDateString("fr-FR")} avec LENK OS`);
  const okCount = m.checks.filter((k) => k.ok).length;
  d.cards([{ label: "Recettes encaissées (net)", value: eurPdf(m.rec), sub: "TTC, livre des recettes" }, { label: "Achats et dépenses (net)", value: eurPdf(m.ach), sub: "TTC, registre des achats" }, { label: "Chiffre d'affaires facturé", value: eurPdf(m.billedHt), sub: "HT, hors brouillons" }, { label: "Contrôles conformes", value: `${okCount} sur ${m.checks.length}`, sub: okCount === m.checks.length ? "Rien à signaler" : "Voir section 3", tone: okCount === m.checks.length ? "ok" : "bad" }]);
  d.section("Entreprise");
  d.kv(([["Dénomination", c.name], ["SIRET", c.siret], ["Forme juridique", c.legalForm], ["RCS / RM", c.rcs], ["N° de TVA", c.tvaNumber], ["Régime de TVA", c.tvaRegime === "franchise" ? "Franchise en base" : c.tvaRegime === "reel" ? "Assujetti à la TVA" : c.tvaRegime], ["Régime d'imposition", TAX[c.taxRegime] ?? c.taxRegime], ["Adresse", c.address], ["Banque", c.bankName]] as [string, string][]).filter(([, v]) => v));
  d.section("Synthèse chiffrée de l'exercice");
  d.kv([["Recettes encaissées, net des annulations (livre des recettes)", `${eurPdf(m.rec)} TTC`], ["Achats et dépenses payés, net des annulations (registre des achats)", `${eurPdf(m.ach)} TTC`], ["Chiffre d'affaires facturé (factures émises, hors brouillons)", `${eurPdf(m.billedHt)} HT · ${eurPdf(m.billedTtc)} TTC`], ["TVA facturée à vos clients", eurPdf(m.billedVat)], ["Dépenses saisies avec justificatif", `${eurPdf(m.expHt)} HT · ${eurPdf(m.expTtc)} TTC`], ["TVA sur les dépenses saisies (à vérifier)", eurPdf(m.expVat)], ["Encaissements au journal bancaire", eurPdf(m.credits)], ["Décaissements au journal bancaire", eurPdf(m.debits)], ...i.bank.accounts.map((a): [string, string] => [`Solde d'ouverture - ${a.name} (au ${fdate(a.opening_date)})`, eurPdf(Number(a.opening_balance))])]);
  d.section("Contrôles de cohérence automatiques");
  d.checks(m.checks);
  if (m.cancels.length) { d.section("Écritures annulées"); d.table([{ key: "d", label: "Date", w: 14 }, { key: "n", label: "Écriture annulée", w: 16 }, { key: "a", label: "Montant TTC", w: 16, align: "right" }, { key: "r", label: "Motif", w: 54 }], m.cancels.map((e) => ({ d: fdate(e.bookedOn), n: `n° ${e.correctionSeq ?? "?"}`, a: eurPdf(e.amountTtc), r: e.reason }))); }
  const cats = new Map<string, number>(); for (const a of i.analyses) for (const x of a.categories) if (x.kind === "achat") cats.set(x.name, round2((cats.get(x.name) ?? 0) + x.total));
  if (cats.size) { const tot = [...cats.values()].reduce((s, v) => s + v, 0); d.section("Dépenses par poste (analyse IA des relevés)"); d.table([{ key: "p", label: "Poste de dépense", w: 60 }, { key: "t", label: "Total TTC", w: 22, align: "right" }, { key: "s", label: "Part", w: 12, align: "right" }], [...cats].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ p: k, t: eurPdf(v), s: `${tot ? Math.round((v / tot) * 100) : 0} %` })), { total: { p: "Total analysé", t: eurPdf(tot), s: "100 %" } }); d.paragraph("Classement automatique à valider : l'IA peut se tromper de poste ; les totaux sont calculés par LENK OS à partir des lignes lues.", 8.5, GREYTEXT); }
  d.section("Relevés bancaires conservés");
  d.table([{ key: "f", label: "Fichier", w: 30 }, { key: "p", label: "Période", w: 22 }, { key: "l", label: "Lignes", w: 9, align: "right" }, { key: "s", label: "Soldes", w: 24 }, { key: "e", label: "État", w: 20 }], i.statements.map((x) => ({ f: x.fileName || "Relevé", p: `${fdate(x.periodStart)} au ${fdate(x.periodEnd)}`, l: x.lines, s: `${x.opening === null ? "?" : eurPdf(x.opening)} puis ${x.closing === null ? "?" : eurPdf(x.closing)}`, e: STATUS[x.status] ?? x.status })), { empty: "Aucun relevé importé." });
  d.section("Contenu du dossier et limites");
  d.table([{ key: "f", label: "Document", w: 34 }, { key: "c", label: "Contenu", w: 66 }], [
    { f: "01 Livre des recettes", c: "Écritures chaînées (empreinte SHA-256), annulations visibles." }, { f: "02 Registre des achats", c: "Idem, pour les achats et dépenses payés." },
    { f: "03 Journal bancaire", c: "Mouvements du compte avec état de rapprochement." }, { f: "04 Relevés bancaires", c: "Soldes, contrôles et continuité d'un relevé à l'autre." },
    { f: "05 Factures émises", c: "Factures et avoirs de l'exercice." }, { f: "06 Dépenses saisies", c: "Dépenses avec taux de TVA et justificatif." },
    { f: "07 Dépenses par poste", c: "Classement des dépenses et encaissements." }, { f: "releves_originaux/", c: "Relevés bancaires d'origine déposés par le dirigeant." }, { f: "donnees_tableur_csv/", c: "Les mêmes tableaux en CSV, à importer dans un tableur ou un logiciel." }]);
  d.paragraph("Ce dossier est un dossier de pré-comptabilité. Ce n'est ni un fichier des écritures comptables (FEC) ni une comptabilité certifiée : il n'y a pas de plan comptable ni d'écritures en partie double.");
  d.paragraph("Conservation : les documents comptables et leurs pièces se conservent 10 ans (code de commerce, art. L123-22) et les pièces fiscales 6 ans (LPF, art. L102 B). À confirmer avec votre expert-comptable.");
  d.paragraph("Les opérations lues par IA proviennent des relevés d'origine : elles doivent être contrôlées avec ces originaux avant toute déclaration.");
  return d.save();
}

const GREYTEXT = rgb(0.42, 0.45, 0.43);

export async function buildPackFiles(i: PackInput, originals: { name: string; data: Uint8Array }[]) {
  const enc = new TextEncoder(), year = i.year, foot = `${i.company.name} - exercice ${year}`;
  const matched = new Set(effectiveMatches(i.bank.matches).map((m) => m.transaction_id));
  const acc = new Map(i.bank.accounts.map((a) => [a.id, a.name]));
  const meta = { company: i.company.name, siret: i.company.siret, ok: i.integrity.ok, brokenSeq: i.integrity.brokenSeq, count: i.integrity.count, lastHash: i.integrity.lastHash };
  const cat = new Map<string, PostTotal>();
  for (const a of i.analyses) for (const c of a.categories) { const k = `${c.kind}|${c.name}`, cur = cat.get(k) ?? { ...c, total: 0, count: 0 }; cur.total = round2(cur.total + c.total); cur.count += c.count; cat.set(k, cur); }
  const tx = i.bank.transactions.filter((t) => t.booked_on.startsWith(String(year))).sort((a, b) => (a.booked_on < b.booked_on ? -1 : 1));
  const sum = (xs: number[]) => eurPdf(round2(xs.reduce((s, v) => s + v, 0)));
  const readme = `DOSSIER EXPERT-COMPTABLE - ${i.company.name} - exercice ${year}\r\nGénéré le ${new Date(i.generatedAt).toLocaleString("fr-FR")} avec LENK OS.\r\n\r\nCommencez par 00_synthese_et_controles.pdf.\r\nLes documents 01 à 07 sont des PDF prêts à lire ou à imprimer.\r\nreleves_originaux/ : relevés bancaires d'origine.\r\ndonnees_tableur_csv/ : les mêmes tableaux en CSV (séparateur « ; », UTF-8) pour un tableur ou un logiciel de comptabilité.\r\n`;
  const pdf = (name: string, data: Uint8Array) => ({ name, data });
  return [
    { name: "00_LISEZ-MOI.txt", data: enc.encode(readme) },
    pdf("00_synthese_et_controles.pdf", await buildPackPdf(i)),
    pdf(`01_livre_des_recettes_${year}.pdf`, new Uint8Array(await buildLedgerPDF(i.entries, "recette", year, meta))),
    pdf(`02_registre_des_achats_${year}.pdf`, new Uint8Array(await buildLedgerPDF(i.entries, "achat", year, meta))),
    pdf(`03_journal_bancaire_${year}.pdf`, await tablePdf({ title: `Journal bancaire ${year}`, sub: `${i.company.name} - mouvements des comptes et état de rapprochement avec les factures et dépenses.`, footer: foot, empty: "Aucun mouvement bancaire sur cette période.", cols: [{ key: "a", label: "Compte", w: 20 }, { key: "d", label: "Date", w: 10 }, { key: "l", label: "Libellé", w: 40 }, { key: "m", label: "Montant", w: 12, align: "right" }, { key: "r", label: "Rapproché", w: 9 }, { key: "o", label: "Origine", w: 14 }], rows: tx.map((t) => ({ a: acc.get(t.account_id) ?? "", d: fdate(t.booked_on), l: t.label, m: eurPdf(Number(t.amount_ttc)), r: matched.has(t.id) ? "Oui" : "Non", o: t.external_key.startsWith("releve:") ? "Relevé" : "Saisie / CSV" })), total: { l: `${tx.length} mouvements - solde net`, m: sum(tx.map((t) => Number(t.amount_ttc))) } })),
    pdf(`04_releves_bancaires_${year}.pdf`, await tablePdf({ title: `Relevés bancaires ${year}`, sub: `${i.company.name} - soldes, contrôles et continuité d'un relevé à l'autre.`, footer: foot, empty: "Aucun relevé importé.", cols: [{ key: "f", label: "Fichier", w: 26 }, { key: "p", label: "Période", w: 17 }, { key: "o", label: "Solde initial", w: 12, align: "right" }, { key: "c", label: "Solde final", w: 12, align: "right" }, { key: "e", label: "Écart", w: 9, align: "right" }, { key: "l", label: "Lignes", w: 7, align: "right" }, { key: "s", label: "État", w: 17 }], rows: i.statements.map((x) => ({ f: x.fileName, p: `${fdate(x.periodStart)} au ${fdate(x.periodEnd)}`, o: x.opening === null ? "" : eurPdf(x.opening), c: x.closing === null ? "" : eurPdf(x.closing), e: x.diff === null ? "" : eurPdf(x.diff), l: x.lines, s: STATUS[x.status] ?? x.status })) })),
    pdf(`05_factures_emises_${year}.pdf`, await tablePdf({ title: `Factures émises ${year}`, sub: `${i.company.name} - factures, acomptes, situations et avoirs.`, footer: foot, empty: "Aucune facture sur cette période.", cols: [{ key: "n", label: "N°", w: 10 }, { key: "d", label: "Date", w: 9 }, { key: "c", label: "Client", w: 18 }, { key: "o", label: "Objet", w: 22 }, { key: "t", label: "Type", w: 9 }, { key: "s", label: "État", w: 8 }, { key: "h", label: "HT", w: 8, align: "right" }, { key: "v", label: "TVA", w: 7, align: "right" }, { key: "x", label: "TTC", w: 9, align: "right" }], rows: i.invoices.map((v) => ({ n: v.number, d: fdate(v.issueDate), c: v.client, o: v.name, t: v.kind === "Avoir" || v.creditFor ? "Avoir" : v.kind, s: v.status, h: eurPdf(v.totalHt), v: eurPdf(v.vat), x: eurPdf(v.totalTtc) })), total: { o: "Total", h: sum(i.invoices.map((v) => v.totalHt)), v: sum(i.invoices.map((v) => v.vat)), x: sum(i.invoices.map((v) => v.totalTtc)) } })),
    pdf(`06_depenses_saisies_${year}.pdf`, await tablePdf({ title: `Dépenses saisies ${year}`, sub: `${i.company.name} - dépenses enregistrées avec taux de TVA et présence du justificatif.`, footer: foot, empty: "Aucune dépense saisie sur cette période.", cols: [{ key: "d", label: "Date", w: 9 }, { key: "f", label: "Fournisseur", w: 18 }, { key: "n", label: "Désignation", w: 24 }, { key: "c", label: "Catégorie", w: 13 }, { key: "h", label: "HT", w: 9, align: "right" }, { key: "t", label: "TVA", w: 6, align: "right" }, { key: "x", label: "TTC", w: 9, align: "right" }, { key: "j", label: "Justificatif", w: 8 }], rows: i.expenses.map((e) => ({ d: fdate(e.spentOn), f: e.supplier, n: e.name, c: e.category, h: eurPdf(e.amountHt), t: `${e.tvaRate} %`, x: eurPdf(e.amountTtc), j: e.hasDocument ? "Oui" : "Non" })), total: { n: "Total", h: sum(i.expenses.map((e) => e.amountHt)), x: sum(i.expenses.map((e) => e.amountTtc)) } })),
    pdf(`07_depenses_et_encaissements_par_poste_${year}.pdf`, await tablePdf({ title: `Dépenses et encaissements par poste ${year}`, sub: `${i.company.name} - classement automatique des lignes des relevés, à valider.`, footer: foot, empty: "Aucune analyse de relevé n'a encore été faite.", cols: [{ key: "s", label: "Sens", w: 16 }, { key: "p", label: "Poste", w: 50 }, { key: "l", label: "Lignes", w: 10, align: "right" }, { key: "t", label: "Total TTC", w: 20, align: "right" }], rows: [...cat.values()].sort((a, b) => (a.kind === b.kind ? b.total - a.total : a.kind === "achat" ? -1 : 1)).map((x) => ({ s: x.kind === "achat" ? "Dépense" : "Encaissement", p: x.name, l: x.count, t: eurPdf(x.total) })) })),
    ...buildCsvFiles(i).map((f) => ({ name: `donnees_tableur_csv/${f.name}`, data: enc.encode(f.text) })),
    ...originals.map((o) => ({ name: `releves_originaux/${o.name}`, data: o.data })),
  ];
}
export { MODE_LABEL, signed };
