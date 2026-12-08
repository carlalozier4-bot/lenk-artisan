/**
 * Préparation de la déclaration de TVA CA3 (3310-CA3-SD) : calcul de chaque case à partir des factures, encaissements
 * rapprochés, dépenses et factures de fonctionnement. Fonctions pures, testées.
 * Numérotation du formulaire 2026 vérifiée sur impots.gouv.fr : A1, A2, E2, 08, 09, 9B, 16, 19, 20, 22, 23, 25/TD, 27, 28, 32.
 * Limites assumées : TVA sur les services (travaux) exigible à l'encaissement par défaut (option « débits » possible) ;
 * TVA déductible retenue à la date de la facture fournisseur ; taux 5,5 / 10 / 20 % (métropole) ; pas de DOM/Corse, ni de CA12 (réel simplifié).
 */
export const round2 = (n: number) => Math.round(n * 100) / 100;

export type Periodicity = "mensuelle" | "trimestrielle";
export type Basis = "encaissements" | "debits";
export type Period = { from: string; to: string; label: string };

/** Période de déclaration : mois (1-12) ou trimestre (1-4). */
export function periodOf(periodicity: Periodicity, year: number, index: number): Period {
  const pad = (n: number) => String(n).padStart(2, "0");
  const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  if (periodicity === "mensuelle") {
    const m = Math.min(12, Math.max(1, index)), last = new Date(Date.UTC(year, m, 0)).getUTCDate();
    return { from: `${year}-${pad(m)}-01`, to: `${year}-${pad(m)}-${pad(last)}`, label: `${MOIS[m - 1]} ${year}` };
  }
  const q = Math.min(4, Math.max(1, index)), m1 = (q - 1) * 3 + 1, m3 = m1 + 2, last = new Date(Date.UTC(year, m3, 0)).getUTCDate();
  return { from: `${year}-${pad(m1)}-01`, to: `${year}-${pad(m3)}-${pad(last)}`, label: `${q}${q === 1 ? "er" : "e"} trimestre ${year} (${MOIS[m1 - 1]} à ${MOIS[m3 - 1]})` };
}
const inPeriod = (d: string | null | undefined, p: Period) => Boolean(d) && String(d).slice(0, 10) >= p.from && String(d).slice(0, 10) <= p.to;

export type TvaInvoice = { id: string; number: string; issueDate: string | null; client: string; kind: string; status: string; totalHt: number; vat: number; taxMention: string; creditFor: string | null };
export type TvaPayment = { invoiceId: string; bookedOn: string; amount: number };
export type TvaPurchase = { id: string; src: "exp" | "op"; label: string; supplier: string; date: string; category: string; ht: number; ttc: number; isAsset?: boolean };
export type TvaInput = {
  period: Period; basis: Basis; invoices: TvaInvoice[]; payments: TvaPayment[]; purchases: TvaPurchase[];
  /** Taux appliqué aux sous-traitances reçues en autoliquidation (20 % par défaut ; 10 ou 5,5 % pour la rénovation). */
  autoRate?: number;
  /** Sous-traitances à exclure de l'autoliquidation (ids). */
  autoExclude?: string[];
  /** Saisies de l'utilisateur. */
  manual?: { immobilisations?: number; creditPrecedent?: number; autresDeductions?: number; regularisations?: number };
};

const rateOf = (inv: TvaInvoice) => (inv.totalHt ? Math.round((Math.abs(inv.vat) / Math.abs(inv.totalHt)) * 1000) / 10 : 0);
const bucket = (rate: number): "20" | "10" | "5.5" | "autre" => (Math.abs(rate - 20) < 0.3 ? "20" : Math.abs(rate - 10) < 0.3 ? "10" : Math.abs(rate - 5.5) < 0.3 ? "5.5" : "autre");
export const isAutoliquidation = (i: TvaInvoice) => /autoliquidation/i.test(i.taxMention) && Math.abs(i.vat) < 0.005;
const isCredit = (i: TvaInvoice) => i.kind === "Avoir" || Boolean(i.creditFor) || i.totalHt < 0;

export type Box = { ht: number; tva: number };
export type Flag = { level: "info" | "warn"; text: string };
export type Declaration = {
  period: Period; basis: Basis;
  A1: number; A2: number; E2: number;
  l08: Box; l09: Box; l9B: Box; lAutre: Box;
  l16: number; l19: number; l19Auto: number; l20: number; l22: number; l2C: number; l23: number;
  l25: number; lTD: number; l27: number; l28: number; l32: number;
  lines: { invoice: string; client: string; date: string; ht: number; tva: number; rate: number; why: string }[];
  autoReceived: { id: string; label: string; supplier: string; date: string; ht: number; tva: number }[];
  deductible: { id: string; label: string; supplier: string; date: string; tva: number; asset: boolean }[];
  flags: Flag[];
};

export function computeDeclaration(inp: TvaInput): Declaration {
  const p = inp.period, flags: Flag[] = [], m = inp.manual ?? {};
  const invs = inp.invoices.filter((i) => i.status !== "Brouillon");
  const payByInv = new Map<string, TvaPayment[]>(); for (const t of inp.payments) payByInv.set(t.invoiceId, [...(payByInv.get(t.invoiceId) ?? []), t]);

  const boxes = { "20": { ht: 0, tva: 0 }, "10": { ht: 0, tva: 0 }, "5.5": { ht: 0, tva: 0 }, autre: { ht: 0, tva: 0 } };
  let E2 = 0; const lines: Declaration["lines"] = [];
  let unmatchedPaid = 0, issuedNotCollected = 0;

  const add = (inv: TvaInvoice, ht: number, tva: number, date: string, why: string) => {
    const rate = rateOf(inv);
    if (isAutoliquidation(inv)) { E2 += ht; lines.push({ invoice: inv.number, client: inv.client, date, ht: round2(ht), tva: 0, rate: 0, why: `${why} - autoliquidation (case E2)` }); return; }
    const b = boxes[bucket(rate)]; b.ht += ht; b.tva += tva;
    lines.push({ invoice: inv.number, client: inv.client, date, ht: round2(ht), tva: round2(tva), rate, why });
  };

  for (const inv of invs) {
    const ttc = round2(Math.abs(inv.totalHt) + Math.abs(inv.vat)); if (ttc === 0) continue;
    const sign = isCredit(inv) ? -1 : 1;
    if (inp.basis === "debits" || isCredit(inv)) {
      // Option pour les débits, ou avoir : fait générateur à la date de la pièce.
      if (inPeriod(inv.issueDate, p)) add(inv, sign * Math.abs(inv.totalHt), sign * Math.abs(inv.vat), String(inv.issueDate), isCredit(inv) ? "avoir" : "facture émise (option débits)");
      continue;
    }
    const pays = (payByInv.get(inv.id) ?? []).filter((t) => inPeriod(t.bookedOn, p));
    for (const t of pays) {
      const share = Math.min(1, Math.abs(t.amount) / ttc), tva = Math.abs(inv.vat) * share, ht = Math.abs(inv.totalHt) * share;
      add(inv, ht, tva, t.bookedOn, `encaissement de ${round2(Math.abs(t.amount)).toFixed(2)} € TTC`);
    }
    if (inv.status === "Payée" && !(payByInv.get(inv.id) ?? []).length && inPeriod(inv.issueDate, p)) unmatchedPaid++;
    if (inv.status === "Émise" && inPeriod(inv.issueDate, p) && !pays.length) issuedNotCollected++;
  }

  // Achats : TVA déductible ; sous-traitance sans TVA = autoliquidation reçue (donneur d'ordre).
  const autoRate = inp.autoRate ?? 20, excl = new Set(inp.autoExclude ?? []);
  let l20 = 0, l19Auto = 0; const deductible: Declaration["deductible"] = [], autoReceived: Declaration["autoReceived"] = []; let A2 = 0, autoTva = 0;
  for (const x of inp.purchases) {
    if (!inPeriod(x.date, p)) continue;
    const vat = Math.max(0, round2(x.ttc - x.ht));
    if (x.category === "Sous-traitance" && vat === 0 && x.ht > 0 && !excl.has(x.id)) {
      const t = round2(x.ht * autoRate / 100); A2 += x.ht; autoTva += t; autoReceived.push({ id: x.id, label: x.label, supplier: x.supplier, date: x.date, ht: round2(x.ht), tva: t }); continue;
    }
    if (vat > 0) { if (x.isAsset) l19Auto += vat; else l20 += vat; deductible.push({ id: x.id, label: x.label, supplier: x.supplier, date: x.date, tva: vat, asset: Boolean(x.isAsset) }); }
  }
  if (autoReceived.length) {
    const b = boxes[bucket(autoRate)]; b.ht += 0; b.tva += autoTva; // la TVA autoliquidée s'ajoute à la TVA brute du taux concerné ; sa base est dans A2
    l20 += autoTva;
  }

  const l08: Box = { ht: round2(boxes["20"].ht + (autoRate === 20 ? A2 : 0)), tva: round2(boxes["20"].tva) };
  const l9B: Box = { ht: round2(boxes["10"].ht + (bucket(autoRate) === "10" ? A2 : 0)), tva: round2(boxes["10"].tva) };
  const l09: Box = { ht: round2(boxes["5.5"].ht + (bucket(autoRate) === "5.5" ? A2 : 0)), tva: round2(boxes["5.5"].tva) };
  const lAutre: Box = { ht: round2(boxes.autre.ht), tva: round2(boxes.autre.tva) };
  const l16 = round2(l08.tva + l09.tva + l9B.tva + lAutre.tva + 0);
  const l19 = round2(l19Auto + (m.immobilisations ?? 0)), l22 = round2(m.creditPrecedent ?? 0), l2C = round2(m.autresDeductions ?? 0);
  const ventesHt = round2(boxes["20"].ht + boxes["10"].ht + boxes["5.5"].ht + boxes.autre.ht);
  const l20r = round2(l20), l23 = round2(l19 + l20r + l22 + l2C);
  const diff = round2(l16 - l23), lTD = diff > 0 ? diff : 0, l25 = diff < 0 ? -diff : 0;
  const l28 = lTD, l27 = l25, l32 = l28;

  if (unmatchedPaid) flags.push({ level: "warn", text: `${unmatchedPaid} facture(s) marquée(s) « Payée » sans encaissement rapproché dans le journal bancaire : leur TVA n'est pas comptée. Rapprochez-les pour qu'elles entrent dans la déclaration.` });
  if (issuedNotCollected) flags.push({ level: "info", text: `${issuedNotCollected} facture(s) émise(s) sur la période et non encaissée(s) : leur TVA sera due au mois d'encaissement (option pour les débits possible).` });
  if (lAutre.tva || lAutre.ht) flags.push({ level: "warn", text: "Des factures ont un taux de TVA différent de 20 %, 10 % et 5,5 % : ligne à compléter à la main (taux particuliers du formulaire)." });
  if (autoReceived.length) flags.push({ level: "info", text: `${autoReceived.length} sous-traitance(s) sans TVA traitée(s) en autoliquidation au taux de ${autoRate} % (donneur d'ordre) : base en A2, TVA en ligne ${bucket(autoRate) === "20" ? "08" : bucket(autoRate) === "10" ? "9B" : "09"}, même montant déductible en ligne 20. Décochez celles qui ne sont pas concernées.` });
  if (E2 > 0) flags.push({ level: "info", text: "Factures émises en autoliquidation (vous êtes sous-traitant) : montant HT à reporter en case E2, sans TVA." });
  if (round2(m.regularisations ?? 0)) flags.push({ level: "info", text: "Régularisations saisies : à reporter en ligne 15 (TVA à reverser) ou 21 (autre TVA à déduire) selon le sens, à ajouter à la main dans le formulaire." });
  if (l25 > 0) flags.push({ level: "info", text: `Crédit de TVA de ${l25.toFixed(2)} € : à reporter (ligne 27) ou à rembourser (ligne 26 avec le formulaire 3519, selon les seuils).` });
  if (!inp.invoices.length && !inp.purchases.length) flags.push({ level: "warn", text: "Aucune facture ni dépense trouvée : vérifiez la période choisie." });

  return { period: p, basis: inp.basis, A1: ventesHt, A2: round2(A2), E2: round2(E2), l08, l09, l9B, lAutre, l16, l19, l19Auto: round2(l19Auto), l20: l20r, l22, l2C, l23, l25, lTD, l27, l28, l32, lines, autoReceived, deductible, flags };
}

export type GuideBox = { code: string; label: string; ht?: number; tva?: number; amount?: number; note?: string };
/** Cases dans l'ordre du formulaire, avec ce qu'il faut recopier. Les lignes à zéro sont indiquées « laisser vide ». */
export function guideBoxes(d: Declaration): { section: string; boxes: GuideBox[] }[] {
  return [
    { section: "A. Montant des opérations réalisées", boxes: [
      { code: "A1", label: "Ventes, prestations de services (opérations taxées, HT)", amount: d.A1, note: "Total HT des travaux et prestations taxés, tous taux confondus" },
      { code: "A2", label: "Autres opérations imposables (HT)", amount: d.A2, note: "Sous-traitance reçue en autoliquidation (vous êtes donneur d'ordre)" },
      { code: "E2", label: "Autres opérations non imposables (HT)", amount: d.E2, note: "Travaux facturés en autoliquidation (vous êtes sous-traitant)" },
    ] },
    { section: "B. Décompte de la TVA à payer (TVA brute)", boxes: [
      { code: "08", label: "Taux normal 20 %", ht: d.l08.ht, tva: d.l08.tva },
      { code: "9B", label: "Taux réduit 10 % (rénovation)", ht: d.l9B.ht, tva: d.l9B.tva },
      { code: "09", label: "Taux réduit 5,5 % (rénovation énergétique)", ht: d.l09.ht, tva: d.l09.tva },
      { code: "16", label: "Total de la TVA brute due", amount: d.l16, note: "Calculé automatiquement par le site : doit être égal à ce montant" },
    ] },
    { section: "C. TVA déductible", boxes: [
      { code: "19", label: "Biens constituant des immobilisations", amount: d.l19, note: "Achats marqués « immobilisation » (matériel, véhicules utilitaires…)" },
      { code: "20", label: "Autres biens et services", amount: d.l20, note: "Matériaux, sous-traitance, charges (+ autoliquidation reçue)" },
      { code: "22", label: "Report du crédit de la déclaration précédente", amount: d.l22, note: "Crédit reporté (ligne 27 de la déclaration précédente), calculé automatiquement" },
      { code: "23", label: "Total de la TVA déductible", amount: d.l23, note: "Calculé par le site" },
    ] },
    { section: "D. TVA due ou crédit", boxes: d.l25 > 0
      ? [{ code: "25", label: "Crédit de TVA", amount: d.l25 }, { code: "27", label: "Crédit à reporter (ligne 25 − ligne 26)", amount: d.l27, note: "Laisser la ligne 26 vide pour reporter" }]
      : [{ code: "TD", label: "TVA due (ligne 16 − ligne 23)", amount: d.lTD }, { code: "28", label: "TVA nette due", amount: d.l28 }, { code: "32", label: "Total à payer", amount: d.l32, note: "Montant à régler par prélèvement ou virement" }] },
  ];
}

export type TvaCheck = { label: string; ok: boolean; detail: string };
/** Contrôles de cohérence avant d'ouvrir le site des impôts. */
export function tvaChecks(d: Declaration): TvaCheck[] {
  const ventesTva = round2(d.l08.tva + d.l09.tva + d.l9B.tva + d.lAutre.tva);
  const th = round2(d.l08.ht * 0.2 + d.l9B.ht * 0.1 + d.l09.ht * 0.055 + d.lAutre.ht * 0);
  return [
    { label: "TVA brute = somme des taux", ok: Math.abs(d.l16 - ventesTva) < 0.01, detail: `Ligne 16 : ${d.l16.toFixed(2)} € · somme des lignes 08, 9B, 09 : ${ventesTva.toFixed(2)} €` },
    { label: "TVA cohérente avec les bases (écart d'arrondi toléré)", ok: Math.abs(th - ventesTva) <= Math.max(1, 0.01 * Math.max(th, 1)) || d.lAutre.ht > 0, detail: `Base × taux = ${th.toFixed(2)} € · TVA calculée sur encaissements = ${ventesTva.toFixed(2)} €` },
    { label: "TVA due ou crédit, jamais les deux", ok: !(d.lTD > 0 && d.l25 > 0), detail: d.l25 > 0 ? `Crédit de ${d.l25.toFixed(2)} €` : `TVA due ${d.lTD.toFixed(2)} €` },
    { label: "Aucun avertissement bloquant", ok: !d.flags.some((f) => f.level === "warn"), detail: d.flags.filter((f) => f.level === "warn").map((f) => f.text).join(" ") || "RAS" },
  ];
}


// ───────────────────────── Crédit reporté, échéances, CA12, évolution ─────────────────────────
/** Périodes de l'année précédant celle choisie. */
function previousPeriods(periodicity: Periodicity, year: number, index: number): Period[] {
  const n = periodicity === "mensuelle" ? index : Math.ceil(index / 3), out: Period[] = [];
  for (let i = 1; i < n; i++) out.push(periodOf(periodicity, year, i));
  return out;
}
/** Déclaration d'une période avec report automatique du crédit de TVA des périodes précédentes de l'année (ligne 22). */
export function declarationWithCarry(inp: Omit<TvaInput, "period">, periodicity: Periodicity, year: number, index: number, startCredit = 0): Declaration & { carry: number } {
  let carry = round2(startCredit);
  for (const pr of previousPeriods(periodicity, year, index)) {
    const prev = computeDeclaration({ ...inp, period: pr, manual: { ...(inp.manual ?? {}), creditPrecedent: carry } });
    carry = prev.l27;
  }
  const d = computeDeclaration({ ...inp, period: periodOf(periodicity, year, periodicity === "mensuelle" ? index : Math.ceil(index / 3)), manual: { ...(inp.manual ?? {}), creditPrecedent: carry } });
  return { ...d, carry };
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);
/** Date limite de dépôt : jour paramétré du mois suivant la fin de période (CA3) ; 2e jour ouvré suivant le 1er mai (CA12, exercice civil). */
export function dueDateOf(kind: "ca3" | "ca12", periodTo: string, dueDay: number | null): string | null {
  const [y, m] = periodTo.split("-").map(Number) as [number, number];
  if (kind === "ca12") {
    const d = new Date(Date.UTC(y + 1, 4, 1)); let n = 0;
    while (n < 2) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) n++; }
    return ymd(d);
  }
  if (!dueDay) return null;
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 0 : m, last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return ymd(new Date(Date.UTC(ny, nm, Math.min(dueDay, last))));
}
/** Temps restant jusqu'à la fin de la journée de l'échéance (heure de Paris approximée par l'heure locale). */
export function countdown(due: string, now: Date) {
  const end = new Date(`${due}T23:59:59`).getTime(), ms = end - now.getTime(), late = ms < 0, a = Math.abs(ms);
  return { late, days: Math.floor(a / 86400000), hours: Math.floor((a % 86400000) / 3600000), minutes: Math.floor((a % 3600000) / 60000), seconds: Math.floor((a % 60000) / 1000) };
}

export type EvolutionPoint = { date: string; collectee: number; deductible: number; net: number };
/** Évolution jour par jour (cumul) de la TVA collectée et de la TVA à déduire sur la période, jusqu'à `upTo`. */
export function evolution(d: Declaration, upTo: string): EvolutionPoint[] {
  const out: EvolutionPoint[] = [], end = d.period.to < upTo ? d.period.to : upTo;
  const col = new Map<string, number>(), ded = new Map<string, number>();
  for (const l of d.lines) col.set(l.date, (col.get(l.date) ?? 0) + l.tva);
  for (const x of d.deductible) ded.set(x.date, (ded.get(x.date) ?? 0) + x.tva);
  for (const a of d.autoReceived) { col.set(a.date, (col.get(a.date) ?? 0) + a.tva); ded.set(a.date, (ded.get(a.date) ?? 0) + a.tva); }
  let c = 0, k = 0;
  for (let t = new Date(`${d.period.from}T00:00:00Z`); ymd(t) <= end; t.setUTCDate(t.getUTCDate() + 1)) {
    const day = ymd(t); c += col.get(day) ?? 0; k += ded.get(day) ?? 0;
    out.push({ date: day, collectee: round2(c), deductible: round2(k), net: round2(c - k) });
  }
  return out;
}

export type Ca12 = {
  year: number; d: Declaration; tvaDue: number; credit: number; acomptesPayes: number; solde: number; excedent: number;
  prochains: { juillet: number; decembre: number } | null; echeance: string;
  boxes: { section: string; boxes: GuideBox[] }[];
};
/** Déclaration annuelle CA12 (réel simplifié) : année civile, acomptes de juillet et décembre déjà versés à déduire. Numéros du formulaire 3517-S. */
export function computeCa12(inp: Omit<TvaInput, "period">, year: number, acomptes: { juillet: number; decembre: number }, creditAnterieur = 0): Ca12 {
  const d = computeDeclaration({ ...inp, period: { from: `${year}-01-01`, to: `${year}-12-31`, label: `exercice ${year}` }, manual: { ...(inp.manual ?? {}), creditPrecedent: creditAnterieur } });
  const brute = d.l16, deductible = d.l23, tvaDue = Math.max(0, round2(brute - deductible)), credit = Math.max(0, round2(deductible - brute));
  const paid = round2(acomptes.juillet + acomptes.decembre), solde = Math.max(0, round2(tvaDue - paid)), excedent = Math.max(0, round2(paid - tvaDue));
  const prochains = tvaDue >= 1000 ? { juillet: round2(tvaDue * 0.55), decembre: round2(tvaDue * 0.4) } : null;
  const boxes: Ca12["boxes"] = [
    { section: "I. TVA brute", boxes: [
      { code: "03", label: "Autres opérations non imposables (HT)", amount: d.E2, note: "Travaux facturés en autoliquidation (vous êtes sous-traitant)" },
      { code: "5A", label: "Opérations taxées au taux normal 20 %", ht: d.l08.ht, tva: d.l08.tva },
      { code: "6C", label: "Opérations taxées au taux réduit 10 %", ht: d.l9B.ht, tva: d.l9B.tva },
      { code: "06", label: "Opérations taxées au taux réduit 5,5 %", ht: d.l09.ht, tva: d.l09.tva },
      { code: "13", label: "Autres opérations imposables (HT)", amount: d.A2, note: "Sous-traitance reçue en autoliquidation : la TVA est incluse dans les lignes de taux ci-dessus" },
      { code: "16", label: "Total de la taxe due", amount: d.l16 },
      { code: "19", label: "Total de la TVA brute due", amount: d.l16, note: "Ligne 16 + 17 + 18 + AD (vides sauf cas particuliers)" },
    ] },
    { section: "II. TVA déductible", boxes: [
      { code: "20", label: "Déductions sur factures", amount: d.l20 },
      { code: "23", label: "TVA déductible sur immobilisations", amount: d.l19 },
      { code: "24", label: "Crédit antérieur non imputé et non remboursé", amount: d.l22 },
      { code: "26", label: "Total de la TVA déductible", amount: d.l23, note: "Calculé par le site" },
    ] },
    { section: "III. TVA nette et acomptes", boxes: [
      { code: credit > 0 ? "29" : "28", label: credit > 0 ? "Crédit de TVA" : "TVA due (ligne 19 − ligne 26)", amount: credit > 0 ? credit : tvaDue },
      { code: "30", label: "Acomptes de juillet et décembre payés", amount: paid, note: "À reporter dans les cases « Acompte 1 » et « Acompte 2 »" },
      { code: excedent > 0 ? "34" : "33", label: excedent > 0 ? "Excédent de versement" : "Solde dû", amount: excedent > 0 ? excedent : solde },
    ] },
    { section: "VI. Récapitulation", boxes: [
      { code: "57", label: "Base de calcul des acomptes de l'exercice suivant", amount: tvaDue, note: prochains ? "Cocher « Juillet » et « Décembre » (case 58)" : "Inférieure à 1 000 € : acomptes non dus" },
      { code: "56", label: "Total à payer", amount: solde },
    ] },
  ];
  return { year, d, tvaDue, credit, acomptesPayes: paid, solde, excedent, prochains, echeance: dueDateOf("ca12", `${year}-12-31`, null) as string, boxes };
}
