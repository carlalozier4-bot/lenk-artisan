/**
 * Écritures d'inventaire et de clôture générées automatiquement : amortissements, emprunts (échéancier), paie, stocks,
 * charges à payer / produits à recevoir / constatés d'avance (avec extourne), report à nouveau, règlement de TVA.
 * Fonctions pures, testées. Les montants saisis par l'entreprise (stocks, FNP, emprunts…) sont des données d'entrée ; le calcul est automatique.
 */
import { round2, type AccRow, type Entry, type Line } from "./accounting";

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(Math.min(d, lastDay(y, m)))}`;
const addMonths = (date: string, n: number) => { const [y, m, d] = date.split("-").map(Number) as [number, number, number]; const t = (y * 12 + (m - 1)) + n; return ymd(Math.floor(t / 12), (t % 12) + 1, d); };
const dr = (account: string, amount: number): Line => ({ account, debit: round2(amount), credit: 0 });
const cr = (account: string, amount: number): Line => ({ account, debit: 0, credit: round2(amount) });
const keep = (lines: Line[]) => lines.filter((l) => l.debit > 0 || l.credit > 0);

// ───────────────────────── Emprunts ─────────────────────────
export type Loan = { id: string; label: string; principal: number; annualRate: number; startDate: string; months: number };
export type LoanPayment = { n: number; date: string; payment: number; interest: number; principal: number; balance: number };
/** Échéancier à mensualités constantes (la 1re échéance tombe un mois après le déblocage). */
export function loanSchedule(l: Loan): LoanPayment[] {
  const r = l.annualRate / 1200, n = l.months, pay = round2(r === 0 ? l.principal / n : (l.principal * r) / (1 - Math.pow(1 + r, -n)));
  const out: LoanPayment[] = []; let bal = round2(l.principal);
  for (let i = 1; i <= n; i++) {
    const interest = round2(bal * r), last = i === n, principal = last ? bal : round2(pay - interest), payment = round2(principal + interest);
    bal = round2(bal - principal); out.push({ n: i, date: addMonths(l.startDate, i), payment, interest, principal, balance: bal });
  }
  return out;
}
/** Intérêts courus entre la dernière échéance et le 31/12 de l'année (base 30/360). */
export function loanAccrued(l: Loan, year: number): number {
  const sched = loanSchedule(l), end = `${year}-12-31`, paid = sched.filter((p) => p.date <= end);
  if (l.startDate > end || paid.length >= sched.length) return 0;
  const last = paid.length ? paid[paid.length - 1]! : null, from = last ? last.date : l.startDate, bal = last ? last.balance : l.principal;
  const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number], days = Math.max(0, (year - fy) * 360 + (12 - fm) * 30 + (30 - Math.min(fd, 30)));
  return round2((bal * l.annualRate / 100 * days) / 360);
}
/** Écritures de l'exercice : déblocage, échéances (capital 164 + intérêts 661), intérêts courus au 31/12 et extourne de ceux de l'exercice précédent. */
export function loanEntries(l: Loan, year: number): { entries: Entry[]; matchTargets: { date: string; amount: number; source: string }[] } {
  const entries: Entry[] = [], targets: { date: string; amount: number; source: string }[] = [];
  if (l.startDate.startsWith(String(year))) { entries.push({ journal: "BQ", date: l.startDate, pieceRef: `EMP-${l.id.slice(0, 6)}`, pieceDate: l.startDate, label: `Déblocage de l'emprunt ${l.label}`, source: `loan:${l.id}:0`, lines: [dr("512000", l.principal), cr("164000", l.principal)] }); targets.push({ date: l.startDate, amount: l.principal, source: `loan:${l.id}:0` }); }
  for (const p of loanSchedule(l)) if (p.date.startsWith(String(year))) {
    entries.push({ journal: "BQ", date: p.date, pieceRef: `EMP-${l.id.slice(0, 6)}-${p.n}`, pieceDate: p.date, label: `Échéance ${p.n}/${l.months} de l'emprunt ${l.label}`, source: `loan:${l.id}:${p.n}`, lines: keep([dr("164000", p.principal), dr("661000", p.interest), cr("512000", p.payment)]) });
    targets.push({ date: p.date, amount: -p.payment, source: `loan:${l.id}:${p.n}` });
  }
  const icne = loanAccrued(l, year);
  if (icne > 0) entries.push({ journal: "OD", date: `${year}-12-31`, pieceRef: `ICNE-${year}`, pieceDate: `${year}-12-31`, label: `Intérêts courus de l'emprunt ${l.label}`, source: `loan:${l.id}:icne`, lines: [dr("661000", icne), cr("168800", icne)] });
  const prev = loanAccrued(l, year - 1);
  if (prev > 0) entries.push({ journal: "OD", date: `${year}-01-01`, pieceRef: `ICNE-${year - 1}`, pieceDate: `${year}-01-01`, label: `Extourne des intérêts courus de l'emprunt ${l.label}`, source: `loan:${l.id}:extourne`, lines: [dr("168800", prev), cr("661000", prev)] });
  return { entries, matchTargets: targets };
}

// ───────────────────────── Immobilisations ─────────────────────────
export type Asset = { id: string; label: string; acquiredOn: string; costHt: number; durationYears: number; account: string };
const ASSET_ACCOUNT: Record<string, string> = { "Engins": "215400", "Locations": "215400", "Transport": "218200", "Logiciels & abonnements": "205000", "Charges générales": "218400", "Matériaux": "218400" };
export const assetAccountFor = (category: string) => ASSET_ACCOUNT[category] ?? "215400";
export const DEFAULT_DURATION: Record<string, number> = { "215400": 5, "218200": 5, "205000": 3, "218300": 3, "218400": 5 };
export const amortAccount = (account: string) => `28${account.slice(1, 4)}0`;
/** Dotation linéaire au prorata du mois d'acquisition, plafonnée à la valeur restante. */
export function assetDotation(a: Asset, year: number): number {
  const ay = Number(a.acquiredOn.slice(0, 4)), am = Number(a.acquiredOn.slice(5, 7));
  if (year < ay || a.durationYears <= 0) return 0;
  const annual = a.costHt / a.durationYears, months = year === ay ? 13 - am : 12;
  let before = 0; for (let y = ay; y < year; y++) before += Math.min(a.costHt - before, annual * (y === ay ? (13 - am) / 12 : 1));
  return round2(Math.max(0, Math.min(a.costHt - before, annual * months / 12)));
}
export function assetEntries(assets: Asset[], year: number): Entry[] {
  return assets.flatMap((a) => { const d = assetDotation(a, year); return d > 0 ? [{ journal: "OD", date: `${year}-12-31`, pieceRef: `AMORT-${year}`, pieceDate: `${year}-12-31`, label: `Dotation aux amortissements ${a.label}`.slice(0, 120), source: `amort:${a.id}`, lines: [dr("681120", d), cr(amortAccount(a.account), d)] } as Entry] : []; });
}

// ───────────────────────── Paie ─────────────────────────
export type PayrollInput = { employeeId: string; date: string; units: number; wageRate: number; costRate: number };
/** Une écriture de paie par mois : rémunérations 641 / charges patronales 645 au débit ; personnel 421 et organismes sociaux 431 au crédit. */
export function payrollEntries(rows: PayrollInput[], year: number): Entry[] {
  const m = new Map<string, { wage: number; cost: number }>();
  for (const r of rows) { if (!r.date.startsWith(String(year))) continue; const k = r.date.slice(0, 7), c = m.get(k) ?? { wage: 0, cost: 0 }; c.wage += r.units * r.wageRate; c.cost += r.units * r.costRate; m.set(k, c); }
  return [...m.entries()].sort().flatMap(([k, v]) => {
    const wage = round2(v.wage), charges = round2(Math.max(0, v.cost - v.wage)), month = Number(k.slice(5)), date = ymd(year, month, 31);
    return wage + charges > 0 ? [{ journal: "PA", date, pieceRef: `PAIE-${k}`, pieceDate: date, label: `Paie ${k.slice(5)}/${year} (rémunérations et charges patronales)`, source: `pay:${k}`, lines: keep([dr("641000", wage), dr("645000", charges), cr("421000", wage), cr("431000", charges)]) } as Entry] : [];
  });
}

// ───────────────────────── Inventaire : stocks, FNP, FAE, CCA, PCA ─────────────────────────
export type ClosingItem = { id: string; kind: "stock" | "fnp" | "fae" | "cca" | "pca"; label: string; account: string; amountHt: number; vat: number };
const VAR_STOCK = (stockAccount: string) => (stockAccount.startsWith("37") ? "603700" : stockAccount.startsWith("32") ? "603200" : "603100");
/** Écritures au 31/12 de `items` (exercice N) et extourne au 01/01 de N+1 (sauf stocks). `initialStock` : solde des comptes de stock repris à l'ouverture. */
export function closingEntries(items: ClosingItem[], prevItems: ClosingItem[], year: number, initialStock: Record<string, number>): Entry[] {
  const out: Entry[] = [], d = `${year}-12-31`, base = (it: ClosingItem, y: number, date: string, rev: boolean) => {
    const ht = round2(it.amountHt), vat = round2(it.vat), ttc = round2(ht + vat); let lines: Line[] = [];
    if (it.kind === "fnp") lines = keep([dr(it.account, ht), dr("44586", vat), cr("408100", ttc)]);
    if (it.kind === "fae") lines = keep([dr("418100", ttc), cr(it.account, ht), cr("44587", vat)]);
    if (it.kind === "cca") lines = keep([dr("486000", ht), cr(it.account, ht)]);
    if (it.kind === "pca") lines = keep([dr(it.account, ht), cr("487000", ht)]);
    if (rev) lines = lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit }));
    return { journal: "OD", date, pieceRef: `${rev ? "EXT" : "INV"}-${it.kind.toUpperCase()}-${y}`, pieceDate: date, label: `${rev ? "Extourne " : ""}${KIND_LABEL[it.kind]} : ${it.label}`.slice(0, 120), source: `${rev ? "ext" : "inv"}:${it.id}`, lines } as Entry;
  };
  for (const it of items.filter((i) => i.kind !== "stock" && i.amountHt + i.vat > 0)) out.push(base(it, year, d, false));
  for (const it of prevItems.filter((i) => i.kind !== "stock" && i.amountHt + i.vat > 0)) out.push(base(it, year - 1, `${year}-01-01`, true));
  for (const [acc, amt] of Object.entries(initialStock)) if (amt > 0) out.push({ journal: "OD", date: d, pieceRef: `STOCK-INI-${year}`, pieceDate: d, label: `Annulation du stock initial ${acc}`, source: `stockini:${acc}`, lines: [dr(VAR_STOCK(acc), amt), cr(acc, amt)] });
  for (const it of items.filter((i) => i.kind === "stock" && i.amountHt > 0)) out.push({ journal: "OD", date: d, pieceRef: `STOCK-FIN-${year}`, pieceDate: d, label: `Stock final : ${it.label}`.slice(0, 120), source: `stockfin:${it.id}`, lines: [dr(it.account, it.amountHt), cr(VAR_STOCK(it.account), it.amountHt)] });
  return out;
}
export const KIND_LABEL: Record<ClosingItem["kind"], string> = { stock: "Stock final", fnp: "Charge à payer (facture non parvenue)", fae: "Produit à recevoir (facture à établir)", cca: "Charge constatée d'avance", pca: "Produit constaté d'avance" };
export const KIND_ACCOUNT_HINT: Record<ClosingItem["kind"], string> = { stock: "310000", fnp: "606000", fae: "704000", cca: "616000", pca: "704000" };

// ───────────────────────── Ouverture (à-nouveaux) ─────────────────────────
/** Report à nouveau depuis les écritures de l'exercice précédent : soldes des comptes de bilan (détail des tiers conservé) + résultat en 120/129. */
export function carryForward(prev: Pick<AccRow, "compteNum" | "auxNum" | "auxLib" | "debit" | "credit" | "ecritureDate">[], year: number): Entry | null {
  const bal = new Map<string, { account: string; aux: string | null; auxLib: string | null; net: number }>(); let result = 0;
  for (const r of prev) {
    const net = r.debit - r.credit, cls = r.compteNum[0];
    if (cls === "6" || cls === "7") { result += net; continue; }
    if (!cls || cls > "5") continue;
    const k = `${r.compteNum}|${r.auxNum ?? ""}`, b = bal.get(k) ?? { account: r.compteNum, aux: r.auxNum ?? null, auxLib: r.auxLib ?? null, net: 0 }; b.net += net; bal.set(k, b);
  }
  const lines: Line[] = [...bal.values()].filter((b) => Math.abs(b.net) >= 0.005).sort((a, b) => a.account.localeCompare(b.account)).map((b) => ({ account: b.account, ...(b.aux ? { aux: b.aux, auxLib: b.auxLib ?? b.aux } : {}), debit: b.net > 0 ? round2(b.net) : 0, credit: b.net < 0 ? round2(-b.net) : 0 }));
  // Le résultat est la différence qui équilibre le bilan repris (écarts d'arrondi inclus).
  result = round2(lines.reduce((acc, l) => acc + l.debit - l.credit, 0));
  if (result > 0) lines.push(cr("120000", result)); else if (result < 0) lines.push(dr("129000", -result));
  if (!lines.length) return null;
  const date = `${year}-01-01`;
  return { journal: "AN", date, pieceRef: `AN-${year}`, pieceDate: date, label: `Report à nouveau de l'exercice ${year - 1}`, source: `an:${year}`, lines };
}
export type OpeningRow = { id: string; account: string; label: string; debit: number; credit: number };
/** Bilan d'ouverture saisi (première année d'utilisation) : doit être équilibré. */
export function manualOpening(rows: OpeningRow[], year: number): Entry | null {
  const lines = rows.filter((r) => r.debit + r.credit > 0).map((r) => ({ account: r.account, debit: round2(r.debit), credit: round2(r.credit) }));
  if (!lines.length) return null;
  const diff = round2(lines.reduce((s, l) => s + l.debit - l.credit, 0));
  if (diff !== 0) throw new Error(`Bilan d'ouverture déséquilibré de ${Math.abs(diff).toFixed(2).replace(".", ",")} € : corrigez-le dans l'onglet Clôture.`);
  const date = `${year}-01-01`;
  return { journal: "AN", date, pieceRef: `AN-${year}`, pieceDate: date, label: `Bilan d'ouverture ${year}`, source: `an:${year}`, lines };
}

// ───────────────────────── TVA : règlement périodique ─────────────────────────
/** Solde les comptes de TVA à la fin de chaque période (collectée 44571 contre déductible 44566/44562, dette 44551 ou crédit 44567 reporté). */
export function vatSettlements(entries: Entry[], periodicity: "mensuelle" | "trimestrielle" | "annuelle_simplifiee", year: number, openingCredit: number): Entry[] {
  const ends: string[] = periodicity === "annuelle_simplifiee" ? [`${year}-12-31`] : periodicity === "trimestrielle" ? [3, 6, 9, 12].map((m) => ymd(year, m, 31)) : Array.from({ length: 12 }, (_, i) => ymd(year, i + 1, 31));
  const out: Entry[] = []; let credit = round2(openingCredit), from = `${year}-01-01`;
  for (const end of ends) {
    let coll = 0, dx = 0, di = 0;
    for (const e of entries) if (e.date >= from && e.date <= end && !e.source.startsWith("tva:")) for (const l of e.lines) {
      if (l.account === "44571") coll += l.credit - l.debit; else if (l.account === "44566") dx += l.debit - l.credit; else if (l.account === "44562") di += l.debit - l.credit;
    }
    coll = round2(coll); dx = round2(dx); di = round2(di);
    const res = round2(coll - dx - di - credit), lines = keep([dr("44571", Math.max(coll, 0)), cr("44566", Math.max(dx, 0)), cr("44562", Math.max(di, 0)), cr("44567", credit), cr("44551", Math.max(res, 0)), dr("44567", Math.max(-res, 0))]);
    // Soldes négatifs inattendus (avoirs, régularisations) : sens inversé.
    if (coll < 0) lines.push(cr("44571", -coll)); if (dx < 0) lines.push(dr("44566", -dx)); if (di < 0) lines.push(dr("44562", -di));
    credit = res < 0 ? -res : 0;
    { const t = new Date(`${end}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + 1); from = t.toISOString().slice(0, 10); }
    if (coll === 0 && dx === 0 && di === 0) continue;
    if (lines.length >= 2) out.push({ journal: "OD", date: end, pieceRef: `TVA-${end.slice(0, 7)}`, pieceDate: end, label: `Règlement de TVA ${end.slice(5, 7)}/${end.slice(0, 4)}`, source: `tva:${end}`, lines });
  }
  return out;
}
