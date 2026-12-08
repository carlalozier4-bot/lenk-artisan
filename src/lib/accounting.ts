/**
 * Comptabilité en partie double des sociétés (régime à l'IS) : plan comptable, génération des écritures à partir des factures,
 * dépenses et relevés, lettrage, contrôles et export FEC (art. A47 A-1 du LPF). Fonctions pures, testées.
 * Limites assumées : exercice = année civile ; pas d'écritures de clôture (amortissements, stocks, charges à payer, paie détaillée) ; bilan d'ouverture à compléter.
 */
export const PLAN: Record<string, string> = {
  "110000": "Report à nouveau", "401000": "Fournisseurs", "411000": "Clients", "44551": "TVA à décaisser", "44566": "TVA déductible sur autres biens et services", "44571": "TVA collectée",
  "101000": "Capital", "108000": "Compte de l'exploitant", "457000": "Associés - dividendes à payer", "120000": "Résultat de l'exercice (bénéfice)", "129000": "Résultat de l'exercice (perte)", "168800": "Intérêts courus sur emprunts", "205000": "Logiciels", "215400": "Matériel industriel", "218200": "Matériel de transport", "218300": "Matériel informatique", "218400": "Mobilier et outillage", "310000": "Stocks de matières premières", "408100": "Fournisseurs - factures non parvenues", "418100": "Clients - produits non encore facturés", "421000": "Personnel - rémunérations dues", "427000": "Personnel - oppositions (saisies sur salaire)", "44562": "TVA déductible sur immobilisations", "44567": "Crédit de TVA à reporter", "44574": "TVA collectée sur encaissements (en attente)", "44586": "TVA sur factures non parvenues", "44587": "TVA sur factures à établir", "486000": "Charges constatées d'avance", "487000": "Produits constatés d'avance", "603100": "Variation des stocks de matières premières", "603200": "Variation des stocks d'approvisionnements", "603700": "Variation des stocks de marchandises", "681120": "Dotations aux amortissements des immobilisations corporelles", "164000": "Emprunts auprès des établissements de crédit", "431000": "Sécurité sociale", "455000": "Associés - comptes courants", "471000": "Compte d'attente (à classer)", "512000": "Banque", "530000": "Caisse", "601000": "Achats stockés - matières premières", "606100": "Fournitures non stockables (eau, énergie)", "606220": "Carburants",
  "606300": "Fournitures d'entretien et petit équipement", "606000": "Achats non stockés de matières et fournitures", "611000": "Sous-traitance générale", "613200": "Locations immobilières", "613500": "Locations mobilières",
  "615000": "Entretien et réparations", "616000": "Primes d'assurances", "621000": "Personnel extérieur à l'entreprise", "622000": "Honoraires", "624000": "Transports", "625000": "Déplacements, missions et réceptions",
  "626000": "Frais postaux et télécommunications", "627000": "Services bancaires", "628000": "Divers (services extérieurs)", "635000": "Autres impôts et taxes", "641000": "Rémunérations du personnel (charges sociales à ventiler)", "641100": "Rémunérations du personnel", "645100": "Cotisations à l'URSSAF", "645300": "Cotisations aux caisses de retraite", "647000": "Autres charges sociales (prévoyance, caisses de congés)", "437000": "Autres organismes sociaux (retraite, prévoyance, caisses)", "442100": "Prélèvement à la source", "645000": "Charges de sécurité sociale et de prévoyance",
  "651000": "Redevances, licences et logiciels", "661000": "Charges d'intérêts", "704000": "Travaux", "740000": "Subventions d'exploitation", "758000": "Produits divers de gestion courante",
 "419100": "Clients - acomptes et avances reçus", "444000": "État - impôt sur les bénéfices", "218000": "Autres immobilisations corporelles", "612000": "Redevances de crédit-bail", "633300": "Participation à la formation continue", "606400": "Fournitures administratives", "623400": "Cadeaux à la clientèle", "671200": "Pénalités, amendes fiscales et pénales", "275000": "Dépôts et cautionnements versés", "409100": "Fournisseurs - avances et acomptes versés", "580000": "Virements internes", "609000": "Rabais, remises et ristournes obtenus", "778800": "Produits exceptionnels divers", "768000": "Autres produits financiers", "775000": "Produits des cessions d'éléments d'actif", "646000": "Cotisations sociales personnelles de l'exploitant", "623000": "Publicité, publications, relations publiques",
};
export const JOURNALS: Record<string, string> = { AN: "Journal des à-nouveaux", VT: "Journal des ventes", AC: "Journal des achats", BQ: "Journal de banque", CA: "Journal de caisse", PA: "Journal de paie", OD: "Journal des opérations diverses" };
const J_ORDER = ["AN", "VT", "AC", "BQ", "CA", "PA", "OD"];

const EXPENSE_CATEGORY: Record<string, string> = { "Matériaux": "601000", "Main-d’œuvre": "641000", "Intérim": "621000", "Sous-traitance": "611000", "Engins": "613500", "Locations": "613500", "Transport": "624000", "Charges générales": "606000" };
const OPERATING_CATEGORY: Record<string, string> = { "Téléphone & internet": "626000", "Assurance": "616000", "Carburant": "606220", "Énergie (eau, électricité, gaz)": "606100", "Loyer & charges de locaux": "613200", "Logiciels & abonnements": "651000", "Entretien & réparations": "615000", "Comptabilité & juridique": "622000", "Fournitures & petit matériel": "606300", "Autre": "628000" };
const POST_EXPENSE: Record<string, string> = {
  "Matériaux & fournitures de chantier": "601000", "Sous-traitance & intérim": "611000", "Salaires & charges sociales": "641000", "Carburant": "606220", "Véhicules (entretien, leasing, péages)": "613500", "Assurances professionnelles": "616000",
  "Énergie des locaux (électricité, eau, gaz)": "606100", "Loyer & charges de locaux": "613200", "Téléphone & internet": "626000", "Logiciels & abonnements": "651000", "Location de matériel & d'engins": "613500", "Frais bancaires & financiers": "627000",
  "Dividendes versés aux associés": "457000", "Impôts, taxes & TVA": "635000", "Comptabilité & juridique": "622000", "Déplacements & repas": "625000", "Autres dépenses": "471000",
  "TVA payée à l'État (déclaration)": "44551", "Impôt sur les bénéfices (IS) & acomptes": "444000", "Intérêts d'emprunt": "661000", "Achat de matériel, outillage durable & véhicules (immobilisations)": "218000", "Crédit-bail & location longue durée": "612000", "Formation professionnelle": "633300",
  "Mutuelle, prévoyance & caisses BTP (salariés)": "645000", "Vêtements de travail & équipements de protection": "606300", "Fournitures administratives & documentation": "606400", "Cadeaux clients, réceptions & dons": "623400", "Amendes & pénalités (non déductibles)": "671200",
  "Dépôts de garantie & cautions versés": "275000", "Acomptes versés aux fournisseurs": "409100", "Virement interne entre mes comptes (sortie)": "580000",
  "Remboursement d'emprunt": "164000", "Cotisations sociales personnelles du dirigeant": "646000", "Entretien, outillage & petit matériel": "606300", "Publicité & communication": "623000",
};
const POST_INCOME: Record<string, string> = { "Encaissements clients": "411000", "Retenues de garantie libérées": "411000", "Acomptes & avances clients": "419100", "Subventions & aides": "740000", "Apports, prêts & virements internes": "471000", "Remboursement de TVA (crédit de TVA)": "44567", "Déblocage d'emprunt": "164000", "Virement interne entre mes comptes (entrée)": "580000", "Remboursements & avoirs fournisseurs": "609000", "Indemnités d'assurance": "778800", "Intérêts & produits financiers": "768000", "Cession de matériel ou de véhicule": "775000", "Dépôts de garantie récupérés": "275000", "Autres recettes": "758000" };

export type Line = { account: string; aux?: string; auxLib?: string; debit: number; credit: number; letKey?: string };
export type Entry = { journal: string; date: string; pieceRef: string; pieceDate: string; label: string; source: string; lines: Line[] };
export type AccRow = { ecritureNum: number; journalCode: string; journalLib: string; ecritureDate: string; compteNum: string; compteLib: string; auxNum: string | null; auxLib: string | null; pieceRef: string; pieceDate: string; ecritureLib: string; debit: number; credit: number; letKey: string | null; validDate: string | null; source: string; lineNo: number; fiscalYear: number };

export const round2 = (n: number) => Math.round(n * 100) / 100;
const abs2 = (n: number) => round2(Math.abs(n));
const PREFIX_LIB: [string, string][] = [["28", "Amortissements des immobilisations"], ["21", "Immobilisations corporelles"], ["20", "Immobilisations incorporelles"], ["31", "Stocks de matières premières"], ["37", "Stocks de marchandises"]];
export const libOf = (account: string) => PLAN[account] ?? PLAN[account.slice(0, 5)] ?? PLAN[account.slice(0, 4) + "00"] ?? PREFIX_LIB.find(([p]) => account.startsWith(p))?.[1] ?? "Compte";

export function tiers(prefix: "C" | "F", name: string) {
  const slug = name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 10) || "DIVERS";
  return { aux: `${prefix}${slug}`, auxLib: name.trim() || "Divers" };
}

export type SrcInvoice = { id: string; number: string; issueDate: string; client: string; kind: string; totalHt: number; vat: number; creditFor: string | null };
export type SrcExpense = { id: string; name: string; category: string; supplier: string; spentOn: string; amountHt: number; tvaRate: number };
export type SrcOperating = { id: string; category: string; supplier: string; number: string; date: string; ht: number; ttc: number };
export type SrcBank = { id: string; bookedOn: string; label: string; amount: number; matches: { invoiceId: string | null; expenseId: string | null; amount: number }[]; post: string | null };
export type SrcOpening = { accountId: string; date: string; amount: number };

export function invoiceEntry(v: SrcInvoice, vatAccount = "44571"): Entry {
  const ht = abs2(v.totalHt), vat = abs2(v.vat), ttc = round2(ht + vat), credit = v.kind === "Avoir" || Boolean(v.creditFor) || v.totalHt < 0;
  const c = tiers("C", v.client), main: Line = { account: "411000", aux: c.aux, auxLib: c.auxLib, debit: credit ? 0 : ttc, credit: credit ? ttc : 0, letKey: `inv:${v.id}` };
  const lines: Line[] = [main, { account: "704000", debit: credit ? ht : 0, credit: credit ? 0 : ht }];
  if (vat > 0) lines.push({ account: vatAccount, debit: credit ? vat : 0, credit: credit ? 0 : vat });
  return { journal: "VT", date: v.issueDate, pieceRef: v.number || v.id.slice(0, 8), pieceDate: v.issueDate, label: `${credit ? "Avoir" : "Facture"} ${v.number} ${v.client}`.trim(), source: `inv:${v.id}`, lines };
}
export type PurchaseOpt = { asset?: { account: string }; autoliqRate?: number };
function purchaseEntry(o: { id: string; src: string; account: string; supplier: string; ref: string; date: string; label: string; ht: number; ttc: number }, opt: PurchaseOpt = {}): Entry {
  const ht = abs2(o.ht), ttc = Math.max(abs2(o.ttc), ht), vat = round2(ttc - ht), f = tiers("F", o.supplier);
  const lines: Line[] = [{ account: opt.asset ? opt.asset.account : o.account, debit: ht, credit: 0 }];
  if (vat > 0) lines.push({ account: opt.asset ? "44562" : "44566", debit: vat, credit: 0 });
  // Autoliquidation (sous-traitance BTP reçue sans TVA) : TVA due et déductible en même temps.
  if (vat === 0 && opt.autoliqRate && ht > 0) { const t = round2(ht * opt.autoliqRate / 100); lines.push({ account: "44566", debit: t, credit: 0 }, { account: "44571", debit: 0, credit: t }); }
  lines.push({ account: "401000", aux: f.aux, auxLib: f.auxLib, debit: 0, credit: ttc, letKey: `${o.src}:${o.id}` });
  return { journal: "AC", date: o.date, pieceRef: o.ref, pieceDate: o.date, label: o.label, source: `${o.src}:${o.id}`, lines };
}
export const expenseEntry = (e: SrcExpense, opt: PurchaseOpt = {}) => purchaseEntry({ id: e.id, src: "exp", account: EXPENSE_CATEGORY[e.category] ?? "606000", supplier: e.supplier || "Fournisseur divers", ref: e.id.slice(0, 8), date: e.spentOn, label: `${e.name} ${e.supplier}`.trim(), ht: e.amountHt, ttc: e.amountHt * (1 + e.tvaRate / 100) }, opt);
export const operatingEntry = (o: SrcOperating, opt: PurchaseOpt = {}) => purchaseEntry({ id: o.id, src: "op", account: OPERATING_CATEGORY[o.category] ?? "628000", supplier: o.supplier || "Fournisseur divers", ref: o.number || o.id.slice(0, 8), date: o.date, label: `${o.category} ${o.supplier}`.trim(), ht: o.ht, ttc: o.ttc }, opt);

export type AccCtx = { kind: "societe" | "ei"; reel?: boolean; onReceipts?: boolean; payroll?: boolean };
/** Taux de TVA estimé selon le poste, pour les dépenses de relevé sans facture rapprochée (0 = TVA non retenue). */
const POST_VAT: Record<string, number> = { "Matériaux & fournitures de chantier": 20, "Carburant": 20, "Véhicules (entretien, leasing, péages)": 20, "Énergie des locaux (électricité, eau, gaz)": 20, "Téléphone & internet": 20, "Logiciels & abonnements": 20, "Location de matériel & d'engins": 20, "Comptabilité & juridique": 20, "Entretien, outillage & petit matériel": 20, "Publicité & communication": 20, "Crédit-bail & location longue durée": 20, "Vêtements de travail & équipements de protection": 20, "Fournitures administratives & documentation": 20 };
export const estimatedVatRate = (post: string | null) => (post ? POST_VAT[post] ?? 0 : 0);
function postAccount(post: string | null, positive: boolean, label: string, ctx: AccCtx = { kind: "societe" }): string {
  if (!post) return "471000";
  if (post === "Prélèvements du dirigeant (rémunération, avances, dividendes)") return ctx.kind === "ei" ? "108000" : "455000";
  if (post === "Dividendes versés aux associés") return ctx.kind === "ei" ? "108000" : "457000";
  if (post === "Cotisations sociales personnelles du dirigeant" && ctx.kind === "ei") return "108000";
  if (post === "Apports, prêts & virements internes") return ctx.kind === "ei" ? "108000" : "455000";
  if (post === "Impôt sur les bénéfices (IS) & acomptes") return ctx.kind === "ei" ? "108000" : "444000";
  if (post === "Mutuelle, prévoyance & caisses BTP (salariés)") return ctx.payroll ? "437000" : "645000";
  const acc = (positive ? POST_INCOME : POST_EXPENSE)[post] ?? "471000";
  if (acc === "635000" && /TVA/i.test(label)) return "44551";
  if (acc === "627000" && /INTER[EÉ]T/i.test(label)) return "661000";
  const social = acc === "641000" && /URSSAF|CIPAV|MSA\b|RETRAITE|PR[EÉ]VOYANCE|AG2R|MALAKOFF|HUMANIS|KLESIA|PRO ?BTP|CIBTP/i.test(label);
  // Avec la paie comptabilisée, le règlement solde la dette (421 personnel, 431 organismes sociaux) au lieu de recréer la charge.
  if (acc === "641000" || social) return ctx.payroll ? (social ? (/RETRAITE|PR[EÉ]VOYANCE|AG2R|MALAKOFF|HUMANIS|KLESIA|PRO ?BTP|CIBTP/i.test(label) ? "437000" : "431000") : "421000") : social ? "645000" : acc;
  if (/(REMBOURSEMENT|ECH[EÉ]ANCE)\s+(DE\s+)?(PR[EÉ]T|EMPRUNT)|ECHEANCE PRET|REMB\.? PRET/i.test(label)) return "164000";
  return acc;
}

/** Saisie manuelle du livre de comptes (espèces, chèque…) : recette ou achat sans pièce rapprochée. Sans facture, aucune TVA déductible n'est retenue sur un achat. */
export type SrcManual = { id: string; kind: "recette" | "achat"; reversal: boolean; date: string; label: string; counterparty: string; amountTtc: number; mode: string; reference: string; vatRate: number; post?: string | null };
const KEYWORD_ACCOUNT: [RegExp, string][] = [
  [/CARBURANT|GAZOLE|STATION|TOTAL ?ENERGIES|ESSO|SHELL|\bBP\b/i, "606220"], [/ASSURANCE|AXA|MAAF|MMA|GENERALI|HISCOX/i, "616000"], [/LOYER|BAIL/i, "613200"],
  [/T[EÉ]L[EÉ]PHONE|ORANGE|SFR|BOUYGUES|FREE\b|INTERNET/i, "626000"], [/MAT[EÉ]RIAU|POINT ?P|LEROY|BRICO|GEDIMAT|LAPEYRE|CEDEO|REXEL|TOUT FAIRE/i, "601000"],
  [/LOCATION|KILOUTOU|LOXAM|HERTZ/i, "613500"], [/P[EÉ]AGE|AUTOROUTE|PARKING|TRAIN|SNCF|RESTAURANT|REPAS|HOTEL/i, "625000"], [/HONORAIRES|COMPTABLE|AVOCAT|NOTAIRE/i, "622000"],
  [/URSSAF|COTISATION|CIPAV|RETRAITE|PR[EÉ]VOYANCE/i, "645000"], [/IMP[OÔ]T|TAXE|CFE/i, "635000"], [/FRAIS BANCAIRE|COMMISSION|AGIOS/i, "627000"], [/SOUS-?TRAIT/i, "611000"], [/FOURNITURE|OUTILLAGE|PETIT/i, "606300"],
];
export const accountForLabel = (label: string) => KEYWORD_ACCOUNT.find(([re]) => re.test(label))?.[1] ?? "471000";
export function manualEntry(m: SrcManual): Entry {
  const ttc = abs2(m.amountTtc), cash = m.mode === "especes", treasury = cash ? "530000" : "512000", journal = cash ? "CA" : "BQ", recette = m.kind === "recette" !== m.reversal; // une annulation inverse le sens
  const lines: Line[] = [];
  const chosen = m.post && m.post !== "Encaissements clients" ? m.post : null;
  if (m.kind === "recette" && chosen) {
    // Catégorie choisie par le dirigeant (remboursement de TVA, emprunt, virement interne…) : compte propre, sans TVA supposée.
    lines.push({ account: treasury, debit: recette ? ttc : 0, credit: recette ? 0 : ttc }, { account: postAccount(chosen, true, m.label), debit: recette ? 0 : ttc, credit: recette ? ttc : 0 });
  } else if (m.kind === "recette") {
    const ht = m.vatRate > 0 ? round2(ttc / (1 + m.vatRate / 100)) : ttc, vat = round2(ttc - ht);
    lines.push({ account: treasury, debit: recette ? ttc : 0, credit: recette ? 0 : ttc }, { account: "704000", debit: recette ? 0 : ht, credit: recette ? ht : 0 });
    if (vat > 0) lines.push({ account: "44571", debit: recette ? 0 : vat, credit: recette ? vat : 0 });
  } else {
    lines.push({ account: m.post ? postAccount(m.post, false, m.label) : accountForLabel(`${m.label} ${m.counterparty}`), debit: recette ? 0 : ttc, credit: recette ? ttc : 0 }, { account: treasury, debit: recette ? ttc : 0, credit: recette ? 0 : ttc });
  }
  return { journal, date: m.date, pieceRef: m.reference || m.id.slice(0, 8), pieceDate: m.date, label: `${m.reversal ? "Annulation " : ""}${m.label}${m.counterparty ? ` - ${m.counterparty}` : ""}`.slice(0, 120), source: `man:${m.id}`, lines };
}

/** Contre-passation exacte d'une écriture : mêmes comptes, tiers et lettrage, débit et crédit inversés (corrige une ligne de relevé annulée dans le livre). */
export function reverseEntry(e: Entry, o: { id: string; date: string; label: string; reason?: string }): Entry {
  return { journal: e.journal, date: o.date, pieceRef: e.pieceRef, pieceDate: o.date, label: `Annulation ${o.label}${o.reason ? ` (${o.reason})` : ""}`.slice(0, 120), source: `man:${o.id}`, lines: e.lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit })) };
}

/** Empreinte canonique des écritures (hors numérotation) : sert à ne réécrire la base que si le contenu a changé. */
export function entrySignature(rows: Pick<AccRow, "journalCode" | "ecritureDate" | "compteNum" | "auxNum" | "pieceRef" | "ecritureLib" | "debit" | "credit" | "source">[]) {
  return rows.map((r) => [r.source, r.journalCode, r.ecritureDate, r.compteNum, r.auxNum ?? "", r.pieceRef, r.ecritureLib, r.debit.toFixed(2), r.credit.toFixed(2)].join("|")).sort().join("\n");
}

export function bankEntry(t: SrcBank, invoices: Map<string, { client: string; vat?: number; ttc?: number }>, expenses: Map<string, { supplier: string }>, ctx: AccCtx = { kind: "societe" }): Entry {
  const total = abs2(t.amount), inflow = t.amount > 0, lines: Line[] = [{ account: "512000", debit: inflow ? total : 0, credit: inflow ? 0 : total }];
  let used = 0;
  const push = (account: string, amount: number, aux?: { aux: string; auxLib: string }, letKey?: string) => {
    const l: Line = { account, debit: inflow ? 0 : amount, credit: inflow ? amount : 0 };
    if (aux) { l.aux = aux.aux; l.auxLib = aux.auxLib; } if (letKey) l.letKey = letKey; lines.push(l);
  };
  for (const m of t.matches) {
    const amt = Math.min(abs2(m.amount), round2(total - used)); if (amt <= 0) continue;
    if (m.invoiceId) {
      const inv = invoices.get(m.invoiceId);
      push("411000", amt, tiers("C", inv?.client ?? "Client divers"), `inv:${m.invoiceId}`);
      // TVA sur encaissements : la TVA de la facture, jusque-là en attente (44574), devient exigible au prorata du règlement.
      if (inflow && ctx.onReceipts && inv?.vat && inv.ttc) { const v = round2(Math.min(inv.vat, (amt * inv.vat) / inv.ttc)); if (v > 0) lines.push({ account: "44574", debit: v, credit: 0 }, { account: "44571", debit: 0, credit: v }); }
    }
    else if (m.expenseId) push("401000", amt, tiers("F", expenses.get(m.expenseId)?.supplier || "Fournisseur divers"), `exp:${m.expenseId}`);
    else continue;
    used = round2(used + amt);
  }
  const rest = round2(total - used);
  let estimated = 0;
  if (rest > 0) {
    const acc = postAccount(t.post, inflow, t.label, ctx), rate = ctx.reel && !inflow && acc.startsWith("6") ? estimatedVatRate(t.post) : 0;
    if (rate > 0) { const ht = round2(rest / (1 + rate / 100)), vat = round2(rest - ht); push(acc, ht); push("44566", vat); estimated = vat; }
    else push(acc, rest, acc === "411000" ? tiers("C", "Clients divers") : undefined);
  }
  return { journal: "BQ", date: t.bookedOn, pieceRef: t.id.slice(0, 8), pieceDate: t.bookedOn, label: `${t.label.slice(0, estimated ? 96 : 120)}${estimated ? " (TVA estimée)" : ""}`, source: `bank:${t.id}`, lines };
}

export function openingEntry(o: SrcOpening): Entry {
  const amt = abs2(o.amount), pos = o.amount >= 0;
  return { journal: "AN", date: o.date, pieceRef: "ANOUVEAU", pieceDate: o.date, label: "Solde bancaire d'ouverture (à compléter par le bilan d'ouverture)", source: `open:${o.accountId}`, lines: [{ account: "512000", debit: pos ? amt : 0, credit: pos ? 0 : amt }, { account: "110000", debit: pos ? 0 : amt, credit: pos ? amt : 0 }] };
}

export const isBalanced = (e: Entry) => Math.abs(e.lines.reduce((s, l) => s + l.debit - l.credit, 0)) < 0.005 && e.lines.length >= 2;

/** Numérote les écritures (ordre : date, journal, source) et les met à plat pour la base. */
export function numberEntries(entries: Entry[], year: number, startNum = 1): AccRow[] {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date) || J_ORDER.indexOf(a.journal) - J_ORDER.indexOf(b.journal) || a.source.localeCompare(b.source));
  const rows: AccRow[] = [];
  sorted.forEach((e, i) => e.lines.forEach((l, k) => rows.push({ ecritureNum: startNum + i, journalCode: e.journal, journalLib: JOURNALS[e.journal] ?? e.journal, ecritureDate: e.date, compteNum: l.account, compteLib: libOf(l.account), auxNum: l.aux ?? null, auxLib: l.auxLib ?? null, pieceRef: e.pieceRef, pieceDate: e.pieceDate, ecritureLib: e.label || "Écriture", debit: l.debit, credit: l.credit, letKey: l.letKey ?? null, validDate: null, source: e.source, lineNo: k, fiscalYear: year })));
  return rows;
}

/** Lettrage : un code par pièce (facture, dépense) dont les débits et crédits tiers s'annulent. */
export function lettering(rows: AccRow[]) {
  const groups = new Map<string, AccRow[]>();
  for (const r of rows) if (r.letKey && r.auxNum) groups.set(r.letKey, [...(groups.get(r.letKey) ?? []), r]);
  const out = new Map<AccRow, { code: string; date: string }>(); let n = 0;
  for (const g of [...groups.values()].sort((a, b) => a[0]!.ecritureNum - b[0]!.ecritureNum)) {
    const d = round2(g.reduce((s, r) => s + r.debit, 0)), c = round2(g.reduce((s, r) => s + r.credit, 0));
    if (d === 0 || Math.abs(d - c) >= 0.005) continue;
    const code = String.fromCharCode(65 + Math.floor(n / 26) % 26) + String.fromCharCode(65 + (n % 26)); n++;
    const date = g.reduce((m, r) => (r.ecritureDate > m ? r.ecritureDate : m), "");
    for (const r of g) out.set(r, { code, date });
  }
  return out;
}

export type FecReport = { errors: string[]; warnings: string[] };
export function checkFec(rows: AccRow[], year: number): FecReport {
  const errors: string[] = [], warnings: string[] = [], byNum = new Map<number, AccRow[]>();
  for (const r of rows) byNum.set(r.ecritureNum, [...(byNum.get(r.ecritureNum) ?? []), r]);
  for (const [num, g] of byNum) {
    const diff = round2(g.reduce((s, r) => s + r.debit - r.credit, 0));
    if (diff !== 0) errors.push(`Écriture n° ${num} déséquilibrée de ${diff.toFixed(2).replace(".", ",")} €.`);
    if (g.length < 2) errors.push(`Écriture n° ${num} : une seule ligne.`);
    if (new Set(g.map((r) => r.journalCode)).size > 1) errors.push(`Écriture n° ${num} : plusieurs journaux.`);
  }
  const nums = [...byNum.keys()].sort((a, b) => a - b);
  if (nums.some((n, i) => n !== i + 1)) warnings.push("La numérotation des écritures n'est pas continue (1, 2, 3…) : elle le devient en régénérant avant validation.");
  for (const r of rows) {
    if (!r.ecritureDate.startsWith(String(year))) { errors.push(`Écriture n° ${r.ecritureNum} datée hors de l'exercice ${year}.`); break; }
    if (!r.validDate) { errors.push("Exercice non validé : la date de validation des écritures est obligatoire dans le FEC."); break; }
  }
  const attente = round2(rows.filter((r) => r.compteNum === "471000").reduce((s, r) => s + r.debit + r.credit, 0));
  if (attente > 0) warnings.push(`${attente.toFixed(2).replace(".", ",")} € restent en compte d'attente 471 : à classer avec l'expert-comptable.`);
  // Contrôles de cohérence avant validation (avertissements : à traiter avec l'expert-comptable, sans bloquer).
  const eur = (n: number) => `${n.toFixed(2).replace(".", ",")} €`;
  const fromBank = (g: AccRow[]) => g.some((r) => r.source.startsWith("bank:"));
  const immoSansTva: number[] = [], immoMontant: number[] = [];
  for (const [num, g] of byNum) {
    if (!fromBank(g)) continue;
    const immo = g.filter((r) => r.compteNum.startsWith("21") && r.debit > 0);
    if (immo.length && !g.some((r) => r.compteNum === "44562" && r.debit > 0)) { immoSansTva.push(num); immoMontant.push(immo.reduce((s2, r) => s2 + r.debit, 0)); }
  }
  if (immoSansTva.length) warnings.push(`${immoSansTva.length} achat(s) d'immobilisation (${eur(round2(immoMontant.reduce((a, b) => a + b, 0)))}) venant du relevé, sans TVA déductible sur immobilisations : rapprochez le paiement de la facture d'achat pour récupérer la TVA (écritures n° ${immoSansTva.slice(0, 5).join(", ")}${immoSansTva.length > 5 ? "…" : ""}).`);
  if (immoSansTva.length && !rows.some((r) => r.compteNum.startsWith("681"))) warnings.push("Des immobilisations sont comptabilisées mais aucune dotation aux amortissements n'existe sur l'exercice : saisissez ces biens dans le module Amortissements.");
  const avoirsFour = round2(rows.filter((r) => r.compteNum === "609000" && fromBank([r])).reduce((s2, r) => s2 + r.credit - r.debit, 0));
  if (avoirsFour !== 0) warnings.push(`${eur(Math.abs(avoirsFour))} de remboursements ou avoirs fournisseurs viennent du relevé : la TVA déductible correspondante n'est pas corrigée, rapprochez-les de l'avoir d'origine.`);
  const interne = round2(rows.filter((r) => r.compteNum === "580000").reduce((s2, r) => s2 + r.debit - r.credit, 0));
  if (interne !== 0) warnings.push(`Les virements internes ne s'annulent pas (écart ${eur(Math.abs(interne))} sur le compte 580) : une sortie ou une entrée correspondante n'est pas classée « Virement interne ».`);
  const divNet = round2(rows.filter((r) => r.compteNum === "457000").reduce((s2, r) => s2 + r.debit - r.credit, 0));
  if (divNet > 0) warnings.push(`${eur(divNet)} de dividendes sont payés sans décision de distribution enregistrée (compte 457 débiteur) : un dividende suppose une décision de l'assemblée des associés sur des sommes distribuables, à constater par une écriture d'opérations diverses ; vérifiez-le avec l'expert-comptable.`);
  if (!rows.length) errors.push("Aucune écriture à exporter.");
  return { errors, warnings };
}

const ymd = (d: string) => d.replace(/-/g, "");
const dec = (n: number) => n.toFixed(2).replace(".", ",");
const clean = (s: string | null) => (s ?? "").replace(/[\t\r\n|]+/g, " ").trim();
export const FEC_HEADERS = ["JournalCode", "JournalLib", "EcritureNum", "EcritureDate", "CompteNum", "CompteLib", "CompAuxNum", "CompAuxLib", "PieceRef", "PieceDate", "EcritureLib", "Debit", "Credit", "EcritureLet", "DateLet", "ValidDate", "Montantdevise", "Idevise"];

/** FEC : fichier texte, séparateur tabulation, dates AAAAMMJJ, montants à virgule, nom SirenFECAAAAMMJJ.txt. */
export function fecRecords(rows: AccRow[]): string[][] {
  const sorted = [...rows].sort((a, b) => a.ecritureNum - b.ecritureNum || a.lineNo - b.lineNo), let_ = lettering(sorted);
  return sorted.map((r) => { const l = let_.get(r); return [r.journalCode, r.journalLib, String(r.ecritureNum), ymd(r.ecritureDate), r.compteNum, clean(r.compteLib), clean(r.auxNum), clean(r.auxLib), clean(r.pieceRef), ymd(r.pieceDate), clean(r.ecritureLib), dec(r.debit), dec(r.credit), l?.code ?? "", l ? ymd(l.date) : "", r.validDate ? ymd(r.validDate) : "", "", ""]; });
}
export const fecFileName = (siren: string, year: number) => `${siren.replace(/\D/g, "").slice(0, 9).padEnd(9, "0")}FEC${year}1231.txt`;
export function buildFec(rows: AccRow[], o: { siren: string; year: number }) {
  const text = [FEC_HEADERS.join("\t"), ...fecRecords(rows).map((r) => r.join("\t"))].join("\r\n") + "\r\n";
  return { text, fileName: fecFileName(o.siren, o.year) };
}

/** Balance générale par compte. */
export function trialBalance(rows: AccRow[]) {
  const m = new Map<string, { account: string; label: string; debit: number; credit: number }>();
  for (const r of rows) { const c = m.get(r.compteNum) ?? { account: r.compteNum, label: r.compteLib, debit: 0, credit: 0 }; c.debit = round2(c.debit + r.debit); c.credit = round2(c.credit + r.credit); m.set(r.compteNum, c); }
  return [...m.values()].sort((a, b) => a.account.localeCompare(b.account));
}

export const effectiveMatches = <T extends { id?: string; corrects_id: string | null }>(ms: T[]) => { const done = new Set(ms.map((m) => m.corrects_id).filter((v): v is string => Boolean(v))); return ms.filter((m) => !m.corrects_id && !(m.id && done.has(m.id))); };

/** Le mode comptabilité en partie double s'active pour les sociétés à l'IS ; les micro-entreprises gardent le livre des recettes et le registre des achats. */
/** Comptabilité complète (FEC) : sociétés à l'IS et entreprises individuelles au réel. */
export const isSociete = (company: { tax_regime?: string | null } | null | undefined) => company?.tax_regime === "societe_is" || company?.tax_regime === "ei_reel";

/** Un exercice ne se valide qu'une fois terminé : à partir du lendemain de sa clôture (31 décembre, exercice civil). Retourne un message d'erreur, ou null si c'est possible. */
export function validationBlocked(year: number, todayIso: string): string | null {
  return todayIso > `${year}-12-31` ? null : `L'exercice ${year} se termine le 31/12/${year} : il ne peut être validé qu'à partir du 01/01/${year + 1}. La validation fige définitivement les écritures.`;
}
