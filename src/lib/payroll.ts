/**
 * Moteur de paie : calcule un bulletin mensuel à partir du pointage, des absences (congés, maladie, AT…) et des indemnités.
 * Fonctions pures. Les taux sont dans une table datée et modifiable (RATES) : ils DOIVENT être vérifiés par le comptable
 * avant la première paie (voir RATES_NOTE). Un bulletin reste « brouillon » tant qu'il n'est pas validé.
 */
import { round2, type Entry, type Line } from "./accounting";

export type Category = "ouvrier" | "etam" | "cadre";
export const CATEGORY_LABEL: Record<Category, string> = { ouvrier: "Employé (niveaux E)", etam: "Agent de maîtrise / technicien (niveaux AM)", cadre: "Cadre (niveaux C)" };
export type AbsenceKind = "conge_paye" | "maladie" | "accident_travail" | "sans_solde" | "ferie_chome" | "intemperies" | "autre_paye";
export const ABSENCE_LABEL: Record<AbsenceKind, string> = { conge_paye: "Congé payé", maladie: "Arrêt maladie", accident_travail: "Accident du travail / maladie pro.", sans_solde: "Absence non rémunérée", ferie_chome: "Jour férié chômé", intemperies: "Intempéries (chômage)", autre_paye: "Autre absence rémunérée" };

/** Taux en vigueur, par date d'effet. Le moteur choisit le jeu applicable au mois du bulletin. */
const BASE_2026 = {
  passMonthly: 4005, smicHourly: 12.02, monthlyHours: 151.67,
  vieillessePlafSal: 6.9, vieillessePlafEmp: 8.55, vieillesseDeplafSal: 0.4, vieillesseDeplafEmp: 2.11,
  maladieEmp: 13, afEmp: 5.25, fnalEmp: 0.1, csaEmp: 0.3, chomageEmp: 4, agsEmp: 0.25,
  retraiteT1Sal: 3.15, retraiteT1Emp: 4.72, retraiteT2Sal: 8.64, retraiteT2Emp: 12.95,
  retraiteEtamT1Sal: 3.4, retraiteEtamT1Emp: 4.47, retraiteEtamT2Sal: 8.89, retraiteEtamT2Emp: 12.7,
  cegT1Sal: 0.86, cegT1Emp: 1.29, cegT2Sal: 1.08, cegT2Emp: 1.62, cetSal: 0.14, cetEmp: 0.21,
  apecSal: 0.024, apecEmp: 0.036, csgDeductible: 6.8, csgNonDeductible: 2.4, crds: 0.5, assietteCsg: 98.25,
  oppbtpEmp: 0.11, oppbtpAssiette: 1.1314, cccaEmp: 0.3, prevOuvrierSal: 0.87, prevOuvrierEmp: 1.72, prevEtamSal: 0.6, prevEtamEmp: 1.25,
  rgTmin: 0.02, rgTdelta: 0.3781, rgTdelta50: 0.3821, rgPower: 1.75, rgThreshold: 3, rgAtCap: 0.49,
  hsExoSalRate: 11.31, hsExoFiscalCap: 7500, hsDeductionPerHour: 1.5,
  panierLimit: 10.4,
};
export type Rates = typeof BASE_2026;
export const RATE_DEFAULTS: Rates = BASE_2026;
export const RATE_LABELS: Record<keyof Rates, { label: string; unit: string; group: string }> = {
  passMonthly: { label: "Plafond de la Sécurité sociale (PASS) mensuel", unit: "€", group: "Plafonds" }, smicHourly: { label: "SMIC horaire brut", unit: "€", group: "Plafonds" }, monthlyHours: { label: "Heures mensualisées (35 h)", unit: "h", group: "Plafonds" },
  vieillessePlafSal: { label: "Vieillesse plafonnée - salarié", unit: "%", group: "Sécurité sociale" }, vieillessePlafEmp: { label: "Vieillesse plafonnée - employeur", unit: "%", group: "Sécurité sociale" }, vieillesseDeplafSal: { label: "Vieillesse déplafonnée - salarié", unit: "%", group: "Sécurité sociale" }, vieillesseDeplafEmp: { label: "Vieillesse déplafonnée - employeur", unit: "%", group: "Sécurité sociale" },
  maladieEmp: { label: "Maladie - employeur", unit: "%", group: "Sécurité sociale" }, afEmp: { label: "Allocations familiales - employeur", unit: "%", group: "Sécurité sociale" }, fnalEmp: { label: "FNAL (moins de 50 salariés) - employeur", unit: "%", group: "Sécurité sociale" }, csaEmp: { label: "Contribution solidarité autonomie - employeur", unit: "%", group: "Sécurité sociale" }, chomageEmp: { label: "Assurance chômage - employeur", unit: "%", group: "Sécurité sociale" }, agsEmp: { label: "AGS - employeur", unit: "%", group: "Sécurité sociale" },
  retraiteT1Sal: { label: "Retraite complémentaire ouvriers/cadres T1 - salarié", unit: "%", group: "Retraite complémentaire" }, retraiteT1Emp: { label: "Retraite complémentaire ouvriers/cadres T1 - employeur", unit: "%", group: "Retraite complémentaire" }, retraiteT2Sal: { label: "Retraite complémentaire ouvriers/cadres T2 - salarié", unit: "%", group: "Retraite complémentaire" }, retraiteT2Emp: { label: "Retraite complémentaire ouvriers/cadres T2 - employeur", unit: "%", group: "Retraite complémentaire" },
  retraiteEtamT1Sal: { label: "Retraite complémentaire ETAM T1 - salarié", unit: "%", group: "Retraite complémentaire" }, retraiteEtamT1Emp: { label: "Retraite complémentaire ETAM T1 - employeur", unit: "%", group: "Retraite complémentaire" }, retraiteEtamT2Sal: { label: "Retraite complémentaire ETAM T2 - salarié", unit: "%", group: "Retraite complémentaire" }, retraiteEtamT2Emp: { label: "Retraite complémentaire ETAM T2 - employeur", unit: "%", group: "Retraite complémentaire" },
  cegT1Sal: { label: "CEG T1 - salarié", unit: "%", group: "Retraite complémentaire" }, cegT1Emp: { label: "CEG T1 - employeur", unit: "%", group: "Retraite complémentaire" }, cegT2Sal: { label: "CEG T2 - salarié", unit: "%", group: "Retraite complémentaire" }, cegT2Emp: { label: "CEG T2 - employeur", unit: "%", group: "Retraite complémentaire" }, cetSal: { label: "CET - salarié", unit: "%", group: "Retraite complémentaire" }, cetEmp: { label: "CET - employeur", unit: "%", group: "Retraite complémentaire" }, apecSal: { label: "APEC cadres - salarié", unit: "%", group: "Retraite complémentaire" }, apecEmp: { label: "APEC cadres - employeur", unit: "%", group: "Retraite complémentaire" },
  csgDeductible: { label: "CSG déductible", unit: "%", group: "CSG / CRDS" }, csgNonDeductible: { label: "CSG non déductible", unit: "%", group: "CSG / CRDS" }, crds: { label: "CRDS", unit: "%", group: "CSG / CRDS" }, assietteCsg: { label: "Assiette CSG/CRDS (part du brut)", unit: "%", group: "CSG / CRDS" },
  oppbtpEmp: { label: "OPPBTP - employeur", unit: "%", group: "Bâtiment" }, oppbtpAssiette: { label: "OPPBTP - coefficient d'assiette", unit: "x", group: "Bâtiment" }, cccaEmp: { label: "CCCA-BTP - employeur", unit: "%", group: "Bâtiment" }, prevOuvrierSal: { label: "Prévoyance PRO BTP ouvriers - salarié", unit: "%", group: "Bâtiment" }, prevOuvrierEmp: { label: "Prévoyance PRO BTP ouvriers - employeur", unit: "%", group: "Bâtiment" }, prevEtamSal: { label: "Prévoyance PRO BTP ETAM - salarié", unit: "%", group: "Bâtiment" }, prevEtamEmp: { label: "Prévoyance PRO BTP ETAM - employeur", unit: "%", group: "Bâtiment" },
  rgTmin: { label: "Réduction générale (RGDU) - Tmin", unit: "", group: "Réduction générale (RGDU)" }, rgTdelta: { label: "RGDU - Tdelta (moins de 50 salariés)", unit: "", group: "Réduction générale (RGDU)" }, rgTdelta50: { label: "RGDU - Tdelta (50 salariés et plus)", unit: "", group: "Réduction générale (RGDU)" }, rgPower: { label: "RGDU - exposant", unit: "", group: "Réduction générale (RGDU)" }, rgThreshold: { label: "RGDU - seuil en multiples du SMIC", unit: "x", group: "Réduction générale (RGDU)" }, rgAtCap: { label: "RGDU - plafond sur la cotisation AT/MP", unit: "%", group: "Réduction générale (RGDU)" },
  hsExoSalRate: { label: "Heures supplémentaires - exonération salariale", unit: "%", group: "Heures supplémentaires" }, hsExoFiscalCap: { label: "Heures supplémentaires - plafond annuel d'exonération fiscale", unit: "€", group: "Heures supplémentaires" }, hsDeductionPerHour: { label: "Heures supplémentaires - déduction forfaitaire employeur par heure", unit: "€", group: "Heures supplémentaires" },
  panierLimit: { label: "Indemnité de repas - limite d'exonération par repas", unit: "€", group: "Frais professionnels" },
};
/** Fusionne les jeux saisis en base avec ceux du code : une ligne en base remplace celle du code à la même date d'effet. */
export function mergeRateSets(db: { from: string; label: string; verifiedOn: string; sources: string[]; rates: Partial<Rates> }[]): RateSet[] {
  const m = new Map<string, RateSet>(RATE_SETS.map((x) => [x.from, x]));
  for (const x of db) m.set(x.from, { from: x.from, label: x.label, verifiedOn: x.verifiedOn, sources: x.sources, r: { ...RATE_DEFAULTS, ...x.rates } });
  return [...m.values()].sort((a, b) => a.from.localeCompare(b.from));
}
export type RateSet = { from: string; label: string; verifiedOn: string; sources: string[]; r: Rates };
const SOURCES = ["service-public.fr (F24542) : formule et paramètres de la réduction générale dégressive unique (RGDU)", "CAPEB : tableau des assiettes et taux de cotisations BTP 2026", "PRO BTP : notice retraite 2026", "FFB / info.gouv.fr : SMIC au 1er juin 2026 (12,31 €/h)"];
/** Jeux de taux triés par date d'effet. Ajouter une ligne à chaque changement (1er janvier : PASS, taux ; 1er juin : SMIC ; 1er avril : intempéries). */
export const RATE_SETS: RateSet[] = [
  { from: "2026-01-01", label: "Taux au 1er janvier 2026", verifiedOn: "2026-11-16", sources: SOURCES, r: BASE_2026 },
  { from: "2026-06-01", label: "Taux au 1er juin 2026 (SMIC 12,31 €)", verifiedOn: "2026-11-16", sources: SOURCES, r: { ...BASE_2026, smicHourly: 12.31 } },
];
/** Jeu de taux applicable à un mois ; `stale` si l'année du bulletin dépasse le dernier jeu publié (ex. janvier 2027 sans mise à jour). */
export function ratesFor(period: string, all: RateSet[] = RATE_SETS): { set: RateSet; stale: boolean; before: boolean } {
  const day = `${period}-01`, sets = [...all].sort((a, b) => a.from.localeCompare(b.from)), cur = [...sets].reverse().find((x) => x.from <= day);
  if (!cur) return { set: sets[0]!, stale: false, before: true };
  return { set: cur, stale: Number(period.slice(0, 4)) > Number(cur.from.slice(0, 4)), before: false };
}
export const RATES_NOTE = "Taux 2026 recoupés sur des sources publiques (service-public.fr pour la réduction générale, SMIC et plafond de la Sécurité sociale). Le taux AT/MP, la prévoyance et la mutuelle prévues par la convention collective des services de l'automobile (IDCC 1090), ainsi que les minima de salaire et la rémunération des vendeurs (commissions sur ventes), dépendent de votre entreprise : à vérifier. Un expert-comptable doit valider ces taux avant la première paie.";

export type PayrollSettings = {
  ape: string; convention: string; urssaf: string; atRate: number; caisseConges: boolean; btp: boolean; versementMobilite: number; formationRate: number;
  prevoyanceAuto: boolean; prevoyanceSal: number; prevoyanceEmp: number; mutuelleSal: number; mutuelleEmp: number; heuresSupDeduction: boolean; caisseCongesRate: number; intemperiesRate: number; effectif50: boolean; payDay: number; mensualisation: boolean; heuresCompl33: boolean;
  extra: { label: string; rateSal: number; rateEmp: number }[];
};
export const DEFAULT_SETTINGS: PayrollSettings = { ape: "", convention: "Services de l'automobile - IDCC 1090", urssaf: "", atRate: 0, caisseConges: false, btp: false, versementMobilite: 0, formationRate: 0.55, prevoyanceAuto: false, prevoyanceSal: 0, prevoyanceEmp: 0, mutuelleSal: 0, mutuelleEmp: 0, heuresSupDeduction: true, caisseCongesRate: 0, intemperiesRate: 0, effectif50: false, payDay: 0, mensualisation: true, heuresCompl33: false, extra: [] };
export function readSettings(raw: unknown): PayrollSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>, n = (k: string, d: number) => (typeof r[k] === "number" && Number.isFinite(r[k] as number) ? (r[k] as number) : d), s = (k: string, d: string) => (typeof r[k] === "string" ? (r[k] as string) : d), b = (k: string, d: boolean) => (typeof r[k] === "boolean" ? (r[k] as boolean) : d);
  const D = DEFAULT_SETTINGS, extra = Array.isArray(r["extra"]) ? (r["extra"] as Record<string, unknown>[]).map((x) => ({ label: String(x["label"] ?? "Cotisation"), rateSal: Number(x["rateSal"] ?? 0) || 0, rateEmp: Number(x["rateEmp"] ?? 0) || 0 })) : [];
  return { ape: s("ape", D.ape), convention: s("convention", D.convention), urssaf: s("urssaf", D.urssaf), atRate: n("atRate", D.atRate), caisseConges: b("caisseConges", D.caisseConges), btp: b("btp", D.btp), versementMobilite: n("versementMobilite", D.versementMobilite), formationRate: n("formationRate", D.formationRate), prevoyanceAuto: b("prevoyanceAuto", D.prevoyanceAuto), prevoyanceSal: n("prevoyanceSal", 0), prevoyanceEmp: n("prevoyanceEmp", 0), mutuelleSal: n("mutuelleSal", 0), mutuelleEmp: n("mutuelleEmp", 0), heuresSupDeduction: b("heuresSupDeduction", D.heuresSupDeduction), caisseCongesRate: n("caisseCongesRate", D.caisseCongesRate), intemperiesRate: n("intemperiesRate", D.intemperiesRate), effectif50: b("effectif50", false), payDay: Math.min(31, Math.max(0, Math.round(n("payDay", 0)))), mensualisation: b("mensualisation", true), heuresCompl33: b("heuresCompl33", false), extra };
}

export type PayProfile = { category: Category; emploi: string; coefficient: string; hireDate: string; pasRate: number; ssn: string; /** Durée hebdomadaire du contrat (35 h = 151,67 h par mois). */ weeklyHours?: number; /** Prime d'assiduité mensuelle (€ brut), soumise à cotisations. */ primeAssiduite?: number; /** Type de contrat : sert aux contrôles (apprenti, professionnalisation, CDD). */ contract?: "cdi" | "cdd" | "apprenti" | "professionnalisation"; /** Éléments particuliers : fin de contrat, primes exceptionnelles, retenues (saisie, avance). */ adjustments?: Adjustment[] };
export type AdjustmentKind = "soumis" | "non_soumis" | "retenue";
export type Adjustment = { period: string; label: string; amount: number; kind: AdjustmentKind };
export const ADJUSTMENT_KIND_LABEL: Record<AdjustmentKind, string> = { soumis: "Élément de salaire (soumis à cotisations)", non_soumis: "Indemnité non soumise à cotisations", retenue: "Retenue sur le net (saisie, avance, acompte)" };
export function readProfile(details: unknown): PayProfile {
  const d = (details && typeof details === "object" ? (details as Record<string, unknown>)["payroll"] : null) as Record<string, unknown> | null, r = d ?? {};
  const cat = String(r["category"] ?? "ouvrier");
  return { category: (["ouvrier", "etam", "cadre"].includes(cat) ? cat : "ouvrier") as Category, emploi: String(r["emploi"] ?? ""), coefficient: String(r["coefficient"] ?? ""), hireDate: String(r["hireDate"] ?? ""), pasRate: Math.max(0, Number(r["pasRate"] ?? 0) || 0), ssn: String(r["ssn"] ?? ""), weeklyHours: (() => { const w = Number(r["weeklyHours"]); return w > 0 && w <= 35 ? w : 35; })(), primeAssiduite: Math.max(0, Number(r["primeAssiduite"] ?? 0) || 0), contract: (["cdi", "cdd", "apprenti", "professionnalisation"].includes(String(r["contract"])) ? String(r["contract"]) : "cdi") as NonNullable<PayProfile["contract"]>, adjustments: (Array.isArray(r["adjustments"]) ? (r["adjustments"] as Record<string, unknown>[]) : []).map((x) => ({ period: String(x["period"] ?? ""), label: String(x["label"] ?? "").slice(0, 120), amount: Math.max(0, Number(x["amount"] ?? 0) || 0), kind: (["soumis", "non_soumis", "retenue"].includes(String(x["kind"])) ? String(x["kind"]) : "soumis") as AdjustmentKind })).filter((x) => /^\d{4}-\d{2}$/.test(x.period) && x.label && x.amount > 0).slice(0, 60) };
}

export type PayInput = {
  period: string; // YYYY-MM
  employer: { name: string; siret: string; address: string };
  employee: { id: string; name: string; payMode: "hourly" | "daily"; payRate: number } & PayProfile;
  settings: PayrollSettings; rateSets?: RateSet[] | undefined;
  timesheets: { date: string; hours: number; days: number }[];
  absences: { kind: AbsenceKind; start: string; end: string; days: number; maintienPct: number }[];
  allowances: { date: string; meal: number; transport: number; travel: number }[];
  /** Cumuls des bulletins validés de l'année précédant cette période. */
  cumul: { gross: number; netTaxable: number; hsExempt: number; cpAcquired: number; cpTaken: number };
};
export type EarnLine = { label: string; qty: number; unit: "h" | "j" | ""; rate: number; amount: number };
export type ContribLine = { code: string; label: string; base: number; rateSal: number; amountSal: number; rateEmp: number; amountEmp: number; group: "urssaf" | "retraite" | "prevoyance" | "caisse" | "csg" };
export type Payslip = {
  period: string; periodStart: string; periodEnd: string; employer: PayInput["employer"] & { ape: string; urssaf: string; convention: string };
  employee: { name: string; emploi: string; coefficient: string; category: Category; hireDate: string; ssn: string };
  unit: "h" | "j"; hoursWorked: number; overtime25: number; overtime50: number;
  earnings: EarnLine[]; informative: string[]; exempt: EarnLine[]; contributions: ContribLine[];
  gross: number; totalSal: number; totalEmp: number; netBeforeTax: number; netTaxable: number; pasRate: number; pas: number; exemptTotal: number; netToPay: number; employerCost: number;
  conges: { acquired: number; taken: number; balance: number }; cumul: { gross: number; netTaxable: number };
  paymentDate: string; /** Retenues sur le net (saisie, avance) : déduites après le prélèvement à la source. */ retenues?: { label: string; amount: number }[]; netPaid?: number; warnings: string[]; computedAt: string; rates: { from: string; label: string; verifiedOn: string }; stale: boolean;
};

const pad = (n: number) => String(n).padStart(2, "0");
const monthEnd = (period: string) => { const [y, m] = period.split("-").map(Number) as [number, number]; return `${period}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`; };
/** Date de paiement (mention obligatoire du bulletin) : jour de paie choisi, sinon dernier jour du mois ; le jour est ramené à la fin du mois si le mois est plus court. */
export const payDate = (period: string, day: number) => { const end = monthEnd(period); return !day || day <= 0 ? end : `${period}-${pad(Math.min(day, Number(end.slice(8))))}`; };
const dow = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const weekdaysBetween = (a: string, b: string) => { let n = 0; for (let t = Date.parse(`${a}T00:00:00Z`); t <= Date.parse(`${b}T00:00:00Z`); t += 86400000) { const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) n++; } return n; };
const mondayOf = (d: string) => { const t = Date.parse(`${d}T00:00:00Z`), w = (dow(d) + 6) % 7; return new Date(t - w * 86400000).toISOString().slice(0, 10); };
/** Jours d'une absence tombant dans le mois (au prorata des jours ouvrés). */
export function absenceDaysIn(a: { start: string; end: string; days: number }, period: string): number {
  const ms = `${period}-01`, me = monthEnd(period), s = a.start > ms ? a.start : ms, e = a.end < me ? a.end : me;
  if (e < s) return 0; const total = weekdaysBetween(a.start, a.end); if (!total) return 0;
  return round2((a.days * weekdaysBetween(s, e)) / total);
}

export function computePayslip(inp: PayInput): Payslip {
  const rs = ratesFor(inp.period, inp.rateSets), R = rs.set.r, S = inp.settings, E = inp.employee, p = inp.period, warnings: string[] = [];
  const daily = E.payMode === "daily", unit: "h" | "j" = daily ? "j" : "h", dayHours = (E.weeklyHours && E.weeklyHours > 0 && E.weeklyHours <= 35 ? E.weeklyHours : 35) / 5, rate = E.payRate;
  if (!(rate > 0)) warnings.push("Taux de rémunération non renseigné sur la fiche salarié.");
  if (rs.stale) warnings.push(`Les taux de ${p.slice(0, 4)} sont en cours de mise à jour : recalculez ce bulletin dès leur publication, avant de le valider.`);
  if (rs.before) warnings.push("Période antérieure à 2026 : les taux de cette année ne sont pas chargés, bulletin à recalculer manuellement.");
  const mine = inp.timesheets.filter((t) => t.date.startsWith(p));
  // Heures travaillées et heures supplémentaires (semaine civile : 35 h, puis +25 % jusqu'à 43 h, +50 % au-delà).
  const weeklyH = E.weeklyHours && E.weeklyHours > 0 && E.weeklyHours <= 35 ? E.weeklyHours : 35;
  let normal = 0, ot25 = 0, ot50 = 0, comp10 = 0, comp25 = 0;
  if (daily) normal = mine.reduce((s, t) => s + t.days, 0);
  else { const weeks = new Map<string, number>(); for (const t of mine) { const k = mondayOf(t.date); weeks.set(k, (weeks.get(k) ?? 0) + t.hours); }
    for (const [k, h] of weeks) { normal += Math.min(h, weeklyH); ot25 += Math.min(Math.max(h - 35, 0), 8); ot50 += Math.max(h - 43, 0);
      if (weeklyH < 35 && h > weeklyH) { const tenth = weeklyH / 10, limit = weeklyH * (S.heuresCompl33 ? 1 / 3 : 1 / 10), c = Math.min(h, 35) - weeklyH; comp10 += Math.min(c, tenth); comp25 += Math.max(c - tenth, 0); if (c > limit + 0.001) warnings.push(`Semaine du ${k.split("-").reverse().join("/")} : ${c.toFixed(1)} h complémentaires au-delà de la limite de ${S.heuresCompl33 ? "un tiers" : "10 %"} de la durée du contrat (${weeklyH} h).`); } if (h > 48) warnings.push(`Semaine du ${k.split("-").reverse().join("/")} : ${h.toFixed(1)} h pointées (maximum légal 48 h).`); } }
  normal = round2(normal); ot25 = round2(ot25); ot50 = round2(ot50); comp10 = round2(comp10); comp25 = round2(comp25);
  // Mensualisation (loi du 19 janvier 1978) : salaire lissé sur la durée contractuelle (35 h/semaine = 151,67 h/mois), quel que soit le nombre de jours du mois ; seules les absences non rémunérées sont déduites, les heures supplémentaires restent payées par tranche (25 % de la 36e à la 43e heure, 50 % au-delà) d'après les pointages de chaque semaine.
  const ms = !daily && S.mensualisation, monthlyH = round2(weeklyH * 52 / 12);
  if (ms && !mine.length) warnings.push("Aucun pointage sur la période : le salaire mensualisé est versé en totalité. Saisissez les absences non rémunérées, sinon elles seront payées.");
  else if (!ms && normal + ot25 + ot50 === 0 && !inp.absences.length) warnings.push("Aucun pointage ni absence sur la période : bulletin à zéro.");
  const earnings: EarnLine[] = [], exempt: EarnLine[] = [], informative: string[] = [], line = (label: string, qty: number, u: "h" | "j", r: number, amount?: number): EarnLine => ({ label, qty: round2(qty), unit: u, rate: round2(r), amount: round2(amount ?? qty * r) });
  if (!ms && normal) earnings.push(line(daily ? "Salaire de base - jours travaillés" : "Salaire de base - heures travaillées", normal, unit, rate));
  if (comp10) earnings.push(line("Heures complémentaires majorées à 10 %", comp10, "h", rate * 1.1));
  if (comp25) earnings.push(line("Heures complémentaires majorées à 25 %", comp25, "h", rate * 1.25));
  if (ot25) earnings.push(line("Heures supplémentaires majorées à 25 %", ot25, "h", rate * 1.25));
  if (ot50) earnings.push(line("Heures supplémentaires majorées à 50 %", ot50, "h", rate * 1.5));
  let cpDays = 0, absDaysPaid = 0, deducted = 0, maintainedHours = 0, countedDeductedDays = 0, sansSoldeDays = 0;
  const caisse = S.caisseConges && E.category === "ouvrier", fdt = (x: string) => x.split("-").reverse().join("/");
  for (const a of inp.absences) {
    const d = absenceDaysIn(a, p); if (d <= 0) continue; const qty = daily ? d : d * dayHours, label = `${ABSENCE_LABEL[a.kind]}`, dates = `du ${fdt(a.start)} au ${fdt(a.end)}`;
    if (ms) {
      if (a.kind === "conge_paye") { cpDays += d; if (caisse) { deducted += qty; countedDeductedDays += d; informative.push(`${label} ${dates} : ${d} j - indemnité versée par la caisse de congés payés (hors bulletin) ; heures déduites du salaire mensualisé.`); } else informative.push(`${label} ${dates} : ${d} j - maintenu dans le salaire mensualisé.`); }
      else if (a.kind === "ferie_chome" || a.kind === "autre_paye") informative.push(`${label} : ${d} j - maintenu dans le salaire mensualisé.`);
      else if (a.kind === "maladie" || a.kind === "accident_travail") { if (a.maintienPct >= 100) informative.push(`${label} : ${d} j - maintenu dans le salaire mensualisé.`); else { deducted += qty; if (a.maintienPct > 0) { earnings.push(line(`${label} - maintien de salaire ${a.maintienPct} %`, qty, unit, rate * a.maintienPct / 100)); maintainedHours += qty; countedDeductedDays += d; } else informative.push(`${label} : ${d} j - non rémunéré par l'employeur (indemnités journalières CPAM, attestation de salaire à transmettre).`); } }
      else if (a.kind === "sans_solde") { deducted += qty; sansSoldeDays += d; informative.push(`${label} : ${d} j - non rémunérée (heures déduites du salaire mensualisé).`); }
      else if (a.kind === "intemperies") { deducted += qty; countedDeductedDays += d; exempt.push(line("Indemnité d'intempéries (75 %, remboursée par la caisse)", qty, unit, rate * 0.75)); }
      continue;
    }
    if (a.kind === "conge_paye") { cpDays += d; if (caisse) informative.push(`${label} ${dates} : ${d} j - indemnité versée par la caisse de congés payés (hors bulletin).`); else { earnings.push(line(`${label} (maintien de salaire)`, qty, unit, rate)); absDaysPaid += d; } }
    else if (a.kind === "ferie_chome" || a.kind === "autre_paye") { earnings.push(line(label, qty, unit, rate)); absDaysPaid += d; }
    else if (a.kind === "maladie" || a.kind === "accident_travail") { if (a.maintienPct > 0) { earnings.push(line(`${label} - maintien de salaire ${a.maintienPct} %`, qty, unit, rate * a.maintienPct / 100)); absDaysPaid += d; } else informative.push(`${label} : ${d} j - non rémunéré par l'employeur (indemnités journalières CPAM, attestation de salaire à transmettre).`); }
    else if (a.kind === "sans_solde") { sansSoldeDays += d; informative.push(`${label} : ${d} j - non rémunérée.`); }
    else if (a.kind === "intemperies") exempt.push(line("Indemnité d'intempéries (75 %, remboursée par la caisse)", qty, unit, rate * 0.75));
  }
  const baseHours = ms ? Math.max(0, round2(monthlyH - deducted)) : normal;
  if (ms && baseHours > 0) earnings.unshift(line(`Salaire de base mensualisé (${weeklyH} h par semaine)`, baseHours, "h", rate));
  if (ms && mine.length && normal < baseHours - dayHours) warnings.push(`Heures pointées (${normal} h) inférieures à la durée contractuelle (${baseHours} h) sans absence saisie : la mensualisation garantit le salaire complet. Saisissez les absences non rémunérées si besoin.`);
  // Indemnités : le panier repas est exonéré dans la limite par repas ; le surplus est soumis à cotisations. Prime d'assiduité : soumise à cotisations.
  const al = inp.allowances.filter((x) => x.date.startsWith(p)), sum = (k: "meal" | "transport" | "travel") => round2(al.reduce((s, x) => s + x[k], 0));
  const mealByDay = new Map<string, number>(); for (const x of al) mealByDay.set(x.date, (mealByDay.get(x.date) ?? 0) + x.meal);
  let mealExempt = 0, mealOver = 0; for (const v of mealByDay.values()) { mealExempt += Math.min(v, R.panierLimit); mealOver += Math.max(0, v - R.panierLimit); }
  mealExempt = round2(mealExempt); mealOver = round2(mealOver);
  if (mealOver > 0) earnings.push({ label: `Panier repas : fraction au-delà de ${R.panierLimit.toFixed(2).replace(".", ",")} € par repas (soumise à cotisations)`, qty: 0, unit: "", rate: 0, amount: mealOver });
  if (mealExempt > 0) warnings.push("Panier repas exonéré seulement si le salarié ne peut pas regagner sa résidence ou son lieu habituel pour le repas (chantier éloigné) : à justifier en cas de contrôle.");
  const prime = E.primeAssiduite && E.primeAssiduite > 0 ? round2(E.primeAssiduite * Math.max(0, 1 - sansSoldeDays / 21.67)) : 0;
  if (prime > 0) earnings.push({ label: sansSoldeDays > 0 ? `Prime d'assiduité (réduite : ${sansSoldeDays} j d'absence non rémunérée)` : "Prime d'assiduité", qty: 0, unit: "", rate: 0, amount: prime });
  // Éléments particuliers du mois (fin de contrat, primes exceptionnelles, retenues).
  const adj = (E.adjustments ?? []).filter((x) => x.period === p), retenues: { label: string; amount: number }[] = [];
  for (const x of adj) {
    if (x.kind === "soumis") earnings.push({ label: x.label, qty: 0, unit: "", rate: 0, amount: round2(x.amount) });
    else if (x.kind === "non_soumis") { exempt.push({ label: x.label, qty: 0, unit: "", rate: 0, amount: round2(x.amount) }); warnings.push(`« ${x.label} » est versée sans cotisations ni prélèvement à la source : vérifiez que cette indemnité est bien exonérée (indemnité de rupture, frais professionnels…).`); }
    else retenues.push({ label: x.label, amount: round2(x.amount) });
  }
  if (E.contract === "apprenti" || E.contract === "professionnalisation") warnings.push("Contrat d'apprentissage ou de professionnalisation : rémunération minimale (pourcentage du SMIC selon l'âge et l'année), exonérations et déclarations spécifiques non calculés par LENK OS. Faites établir et contrôler ce bulletin par votre expert-comptable.");
  if (E.contract === "cdd" && adj.length === 0 && inp.period) warnings.push("Salarié en CDD : à la fin du contrat, pensez à l'indemnité de fin de contrat (10 % de la rémunération brute totale, sauf cas d'exclusion) et à l'indemnité compensatrice de congés payés (ajoutez-les dans « Éléments particuliers du mois » de la fiche salarié).");
  const gross = round2(earnings.reduce((s, l) => s + l.amount, 0));
  const hsAmount = round2(ot25 * rate * 1.25 + ot50 * rate * 1.5 + comp10 * rate * 1.1 + comp25 * rate * 1.25), hsHours = ot25 + ot50, compH = comp10 + comp25;
  for (const [k, label] of [["meal", "Indemnités de panier repas"], ["travel", "Indemnités de trajet"], ["transport", "Indemnités de transport"]] as const) { const v = k === "meal" ? mealExempt : sum(k); if (v > 0) exempt.push({ label, qty: 0, unit: "", rate: 0, amount: v }); }
  const exemptTotal = round2(exempt.reduce((s, l) => s + l.amount, 0));

  // Cotisations
  const cs: ContribLine[] = [], add = (code: string, label: string, base: number, rs: number, re: number, group: ContribLine["group"]) => { base = round2(base); if (base <= 0 && !(rs || re)) return; if (base === 0) return; cs.push({ code, label, base, rateSal: rs, amountSal: round2(base * rs / 100), rateEmp: re, amountEmp: round2(base * re / 100), group }); };
  const pass = R.passMonthly, t1 = Math.min(gross, pass), t2 = Math.min(Math.max(gross - pass, 0), 7 * pass), etam = E.category === "etam" && S.btp; // taux ETAM spécifiques au BTP ; hors BTP, Agirc-Arrco standard pour tous les non-cadres
  const hoursForSmic = daily ? (normal + absDaysPaid) * dayHours : ms ? baseHours + ot25 + ot50 + compH + maintainedHours : normal + ot25 + ot50 + absDaysPaid * dayHours;
  if (gross > 0) {
    add("SS-MAL", "Sécurité sociale - maladie, maternité, invalidité, décès", gross, 0, R.maladieEmp, "urssaf");
    add("SS-VP", "Sécurité sociale - vieillesse plafonnée", t1, R.vieillessePlafSal, R.vieillessePlafEmp, "urssaf");
    add("SS-VD", "Sécurité sociale - vieillesse déplafonnée", gross, R.vieillesseDeplafSal, R.vieillesseDeplafEmp, "urssaf");
    add("AF", "Allocations familiales", gross, 0, R.afEmp, "urssaf");
    add("AT", "Accidents du travail - maladies professionnelles", gross, 0, S.atRate, "urssaf");
    add("FNAL", "FNAL (plafonné)", t1, 0, R.fnalEmp, "urssaf");
    add("CSA", "Contribution solidarité autonomie", gross, 0, R.csaEmp, "urssaf");
    add("CHO", "Assurance chômage", Math.min(gross, 4 * pass), 0, R.chomageEmp, "urssaf");
    add("AGS", "AGS", Math.min(gross, 4 * pass), 0, R.agsEmp, "urssaf");
    add("FORM", "Contribution formation professionnelle", gross, 0, S.formationRate, "urssaf");
    if (S.versementMobilite > 0) add("VM", "Versement mobilité", gross, 0, S.versementMobilite, "urssaf");
    add("RET-T1", "Retraite complémentaire Agirc-Arrco - tranche 1", t1, etam ? R.retraiteEtamT1Sal : R.retraiteT1Sal, etam ? R.retraiteEtamT1Emp : R.retraiteT1Emp, "retraite");
    add("RET-T2", "Retraite complémentaire Agirc-Arrco - tranche 2", t2, etam ? R.retraiteEtamT2Sal : R.retraiteT2Sal, etam ? R.retraiteEtamT2Emp : R.retraiteT2Emp, "retraite");
    add("CEG-T1", "Contribution d'équilibre général - tranche 1", t1, R.cegT1Sal, R.cegT1Emp, "retraite");
    add("CEG-T2", "Contribution d'équilibre général - tranche 2", t2, R.cegT2Sal, R.cegT2Emp, "retraite");
    if (gross > pass) add("CET", "Contribution d'équilibre technique (rémunération supérieure au plafond)", t1 + t2, R.cetSal, R.cetEmp, "retraite");
    if (E.category === "cadre") add("APEC", "APEC", Math.min(gross, 4 * pass), R.apecSal, R.apecEmp, "urssaf");
    const custom = S.prevoyanceSal || S.prevoyanceEmp, pvSal = custom ? S.prevoyanceSal : S.btp && S.prevoyanceAuto && E.category === "ouvrier" ? R.prevOuvrierSal : S.btp && S.prevoyanceAuto && etam ? R.prevEtamSal : 0, pvEmp = custom ? S.prevoyanceEmp : S.btp && S.prevoyanceAuto && E.category === "ouvrier" ? R.prevOuvrierEmp : S.btp && S.prevoyanceAuto && etam ? R.prevEtamEmp : 0;
    if (pvSal || pvEmp) add("PREV", "Prévoyance", gross, pvSal, pvEmp, "prevoyance");
    if (S.mutuelleSal || S.mutuelleEmp) cs.push({ code: "MUT", label: "Complémentaire santé (forfait)", base: round2(S.mutuelleSal || S.mutuelleEmp), rateSal: 0, amountSal: round2(S.mutuelleSal), rateEmp: 0, amountEmp: round2(S.mutuelleEmp), group: "prevoyance" });
    if (S.btp && E.category === "ouvrier" && S.caisseConges) add("CIBTP", "Caisse de congés payés du BTP", gross, 0, S.caisseCongesRate, "caisse");
    if (S.btp && E.category !== "cadre") add("INTEMP", "Chômage intempéries BTP", gross, 0, S.intemperiesRate, "caisse");
    if (S.btp) { add("OPPBTP", "OPPBTP", gross * R.oppbtpAssiette, 0, R.oppbtpEmp, "caisse"); add("CCCA", "CCCA-BTP (formation des apprentis)", gross, 0, R.cccaEmp, "caisse"); }
    for (const x of S.extra) add("EXTRA", x.label, gross, x.rateSal, x.rateEmp, "prevoyance");
    const prevEmp = pvEmp * gross / 100 + S.mutuelleEmp, csgBase = Math.min(gross, 4 * pass) * R.assietteCsg / 100 + Math.max(gross - 4 * pass, 0) + prevEmp;
    add("CSG-D", "CSG déductible de l'impôt sur le revenu", csgBase, R.csgDeductible, 0, "csg");
    add("CSG-N", "CSG non déductible de l'impôt sur le revenu", csgBase, R.csgNonDeductible, 0, "csg");
    add("CRDS", "CRDS non déductible de l'impôt sur le revenu", csgBase, R.crds, 0, "csg");
    // Réduction générale dégressive unique (RGDU, depuis le 01/01/2026) : C = Tmin + Tdelta x [ (3 x SMIC / rémunération - 1) / 2 ]^P, plafonnée à Tmin + Tdelta, nulle à partir de 3 SMIC.
    const smicBase = R.smicHourly * hoursForSmic, tdelta = S.effectif50 ? R.rgTdelta50 : R.rgTdelta;
    if (smicBase > 0 && gross < R.rgThreshold * smicBase) { const x = (R.rgThreshold * smicBase / gross - 1) / 2, c = Math.round(Math.min(R.rgTmin + tdelta, R.rgTmin + tdelta * Math.pow(Math.max(x, 0), R.rgPower)) * 10000) / 10000, red = round2(c * gross); if (red > 0) cs.push({ code: "RGDU", label: "Réduction générale dégressive unique (RGDU)", base: round2(gross), rateSal: 0, amountSal: 0, rateEmp: round2(-c * 100), amountEmp: -red, group: "urssaf" }); }
    if (hsHours > 0 && S.heuresSupDeduction) { const d = round2(hsHours * R.hsDeductionPerHour); cs.push({ code: "DFHS", label: "Déduction forfaitaire patronale heures supplémentaires", base: round2(hsHours), rateSal: 0, amountSal: 0, rateEmp: 0, amountEmp: -d, group: "urssaf" }); }
    if (hsAmount > 0) { const legal = cs.filter((c) => ["SS-VP", "SS-VD", "RET-T1", "RET-T2", "CEG-T1", "CEG-T2", "CET"].includes(c.code)).reduce((s, c) => s + c.amountSal, 0), exo = round2(Math.min(hsAmount * R.hsExoSalRate / 100, legal * hsAmount / gross)); if (exo > 0) cs.push({ code: "EXOHS", label: "Exonération de cotisations salariales sur heures supplémentaires", base: round2(hsAmount), rateSal: round2(-exo / hsAmount * 100), amountSal: -exo, rateEmp: 0, amountEmp: 0, group: "urssaf" }); }
  }
  const totalSal = round2(cs.reduce((s, c) => s + c.amountSal, 0)), totalEmp = round2(cs.reduce((s, c) => s + c.amountEmp, 0));
  const netBeforeTax = round2(gross - totalSal), nonDeductible = round2(cs.filter((c) => c.code === "CSG-N" || c.code === "CRDS").reduce((s, c) => s + c.amountSal, 0));
  const hsExemptFiscal = round2(Math.max(0, Math.min(hsAmount, R.hsExoFiscalCap - inp.cumul.hsExempt)));
  const prevEmpAmt = round2(cs.filter((c) => c.group === "prevoyance").reduce((s, c) => s + c.amountEmp, 0));
  const netTaxable = round2(Math.max(0, gross - (totalSal - nonDeductible) + prevEmpAmt - hsExemptFiscal));
  if (inp.employee.pasRate === 0 && netTaxable > 0) warnings.push("Taux de prélèvement à la source à 0 % : renseignez le taux transmis par l'administration fiscale (DSN).");
  const pas = round2(netTaxable * inp.employee.pasRate / 100), netToPay = round2(netBeforeTax + exemptTotal - pas), retenueTotal = round2(retenues.reduce((t, r) => t + r.amount, 0)), netPaid = round2(netToPay - retenueTotal);
  if (retenueTotal > 0) warnings.push("Retenue sur salaire : une saisie sur rémunération ne peut porter que sur la fraction saisissable (barème annuel, majoré par personne à charge) et doit laisser au salarié au moins le montant du RSA pour une personne seule. Vous calculez la quotité et en êtes responsable ; ce montant n'est pas contrôlé par LENK OS.");
  if (netPaid < 0) warnings.push("Les retenues dépassent le net à payer : bulletin à corriger.");
  const employerCost = round2(gross + exemptTotal + totalEmp);
  if (!S.atRate) warnings.push("Taux d'accident du travail non renseigné (notification CARSAT) : cotisation AT/MP à 0 %.");
  if (!S.ape || !inp.employer.siret) warnings.push("Code APE ou SIRET manquant : mentions obligatoires du bulletin incomplètes.");
  if (!E.ssn) warnings.push("Numéro de sécurité sociale du salarié non renseigné.");
  else if (!/^[12]\d{12}(\d{2})?$|^[12][0-9AB]{12}(\d{2})?$/.test(E.ssn.replace(/\s/g, ""))) warnings.push("Numéro de sécurité sociale au format inhabituel (13 chiffres + clé de 2 chiffres attendus) : vérifiez-le sur la carte Vitale ou l'attestation.");
  const hourlyRate = daily ? rate / dayHours : rate;
  if (rate > 0 && hourlyRate < R.smicHourly - 0.005) warnings.push(`Taux horaire équivalent de ${hourlyRate.toFixed(2).replace(".", ",")} € inférieur au SMIC (${R.smicHourly.toFixed(2).replace(".", ",")} € brut de l'heure) : un bulletin ne peut pas être validé en dessous du minimum légal (hors cas particuliers : apprenti, contrat de professionnalisation, temps partiel proratisé).`);
  const workedDays = daily ? normal : ((ms ? baseHours : normal) + ot25 + ot50 + comp10 + comp25) / dayHours, acquired = round2(2.5 * Math.min(1, ms ? (workedDays + countedDeductedDays) / 21.67 : (workedDays + absDaysPaid + cpDays) / 21.67));
  return {
    period: p, periodStart: `${p}-01`, periodEnd: monthEnd(p), employer: { ...inp.employer, ape: S.ape, urssaf: S.urssaf, convention: S.convention },
    employee: { name: E.name, emploi: E.emploi, coefficient: E.coefficient, category: E.category, hireDate: E.hireDate, ssn: E.ssn },
    unit, hoursWorked: round2((ms ? baseHours : normal) + ot25 + ot50 + comp10 + comp25), overtime25: ot25, overtime50: ot50, earnings, informative, exempt, contributions: cs,
    gross, totalSal, totalEmp, netBeforeTax, netTaxable, pasRate: inp.employee.pasRate, pas, exemptTotal, netToPay, employerCost,
    conges: { acquired: round2(inp.cumul.cpAcquired + acquired), taken: round2(inp.cumul.cpTaken + cpDays), balance: round2(inp.cumul.cpAcquired + acquired - inp.cumul.cpTaken - cpDays) },
    cumul: { gross: round2(inp.cumul.gross + gross), netTaxable: round2(inp.cumul.netTaxable + netTaxable) }, paymentDate: payDate(p, S.payDay), retenues, netPaid, warnings, computedAt: new Date().toISOString(), rates: { from: rs.set.from, label: rs.set.label, verifiedOn: rs.set.verifiedOn }, stale: rs.stale,
  };
}

// ───────────────────────── Écritures comptables (journal de paie) ─────────────────────────
const side = (account: string, signedDebit: number): Line => (signedDebit >= 0 ? { account, debit: round2(signedDebit), credit: 0 } : { account, debit: 0, credit: round2(-signedDebit) });
/** Une écriture par mois à partir des bulletins validés : 641100 rémunérations, 645100/645300/647000 charges patronales ; 421 net, 442100 PAS, 431 URSSAF, 437 retraite/prévoyance/caisses. */
export function payslipEntries(slips: Payslip[], year: number): Entry[] {
  const byMonth = new Map<string, Payslip[]>(); for (const s of slips) if (s.period.startsWith(String(year))) byMonth.set(s.period, [...(byMonth.get(s.period) ?? []), s]);
  return [...byMonth.entries()].sort().flatMap(([period, list]) => {
    const g = (grp: ContribLine["group"][], k: "amountSal" | "amountEmp") => round2(list.reduce((t, s) => t + s.contributions.filter((c) => grp.includes(c.group)).reduce((u, c) => u + c[k], 0), 0));
    const ret = round2(list.reduce((t, s) => t + (s.retenues ?? []).reduce((u, r) => u + r.amount, 0), 0)), gross = round2(list.reduce((t, s) => t + s.gross + s.exemptTotal, 0)), net = round2(list.reduce((t, s) => t + s.netToPay, 0)), pas = round2(list.reduce((t, s) => t + s.pas, 0));
    const e645100 = g(["urssaf", "csg"], "amountEmp"), e645300 = g(["retraite"], "amountEmp"), e647 = g(["prevoyance", "caisse"], "amountEmp");
    const c437 = round2(g(["retraite", "prevoyance", "caisse"], "amountSal") + e645300 + e647), debitTotal = round2(gross + e645100 + e645300 + e647);
    const c431 = round2(debitTotal - net - pas - c437), date = monthEnd(period);
    const lines = [side("641100", gross), side("645100", e645100), side("645300", e645300), side("647000", e647), side("421000", -(net - ret)), side("427000", -ret), side("442100", -pas), side("437000", -c437), side("431000", -c431)].filter((l) => l.debit > 0 || l.credit > 0);
    return gross > 0 ? [{ journal: "PA", date, pieceRef: `PAIE-${period}`, pieceDate: date, label: `Paie ${period.slice(5)}/${year} (${list.length} bulletin${list.length > 1 ? "s" : ""} validé${list.length > 1 ? "s" : ""})`, source: `payslip:${period}`, lines } as Entry] : [];
  });
}
