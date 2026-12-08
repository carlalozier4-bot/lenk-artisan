/**
 * Préparation de la DSN mensuelle : échéance, données par établissement et par salarié, montants par organisme,
 * événements à signaler (arrêts de travail). LENK OS ne génère PAS le fichier DSN : ces données servent à la personne
 * ou à l'outil qui le dépose (comptable, logiciel de paie compatible DSN, service simplifié de l'Urssaf).
 */
import { round2 } from "./accounting";
import { PackDoc } from "./pack-pdf";
import { ABSENCE_LABEL, CATEGORY_LABEL, type AbsenceKind, type Payslip, type PayrollSettings } from "./payroll";

const fd = (d: string) => d.split("-").reverse().join("/");
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const nextWorking = (d: Date) => { while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1); return d; };
/** Date limite de la DSN mensuelle : le 5 (50 salariés et plus) ou le 15 (moins de 50) du mois suivant, reportée au jour ouvré suivant (jours fériés non pris en compte). */
export function dsnDueDate(period: string, employees50: boolean): string {
  const [y, m] = period.split("-").map(Number) as [number, number];
  return ymd(nextWorking(new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, employees50 ? 5 : 15))));
}
/** Délai de 5 jours ouvrés pour le signalement d'un arrêt de travail (jours fériés non pris en compte). */
export function signalDeadline(start: string): string { const d = new Date(`${start}T00:00:00Z`); let n = 0; while (n < 5) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) n++; } return ymd(d); }

export type DsnSlip = { name: string; employeeId: string; status: "draft" | "validated" | "live"; snapshot: Payslip; ssn: string };
export type DsnAbsence = { employeeId: string; name: string; kind: AbsenceKind; start: string; end: string; days: number };
/** Identité et contrat d'un salarié telle que saisie dans son dossier RH (colonnes de la table employees). */
export type DsnIdentity = { employeeId: string; name: string; ssn: string; birthDate: string; birthPlace: string; address: string; postalCode: string; city: string; contractType: string; hireDate: string; contractEndDate: string };
export type DsnInput = { period: string; today: string; employer: { name: string; siret: string; address: string }; settings: PayrollSettings; slips: DsnSlip[]; absences: DsnAbsence[]; employees: number; identities?: DsnIdentity[] | undefined };

/** Données d'état civil, d'adresse et de contrat exigées par la norme DSN et absentes du dossier d'un salarié. */
export function dsnIdentityGaps(x: DsnIdentity): string[] {
  const g: string[] = [];
  if (!x.ssn.replace(/\s/g, "")) g.push("numéro de sécurité sociale");
  if (!x.birthDate) g.push("date de naissance");
  if (!x.birthPlace.trim()) g.push("lieu de naissance");
  if (!x.address.trim() || !x.postalCode.trim() || !x.city.trim()) g.push("adresse complète (rue, code postal, commune)");
  if (!x.contractType) g.push("nature du contrat (CDI, CDD…)");
  if (!x.hireDate) g.push("date d'embauche");
  if (x.contractType === "CDD" && !x.contractEndDate) g.push("date de fin du CDD");
  return g;
}

export type DsnEmployee = { name: string; ssn: string; emploi: string; category: string; hireDate: string; hours: string; gross: number; netTaxable: number; pasRate: number; pas: number; netToPay: number; totalSal: number; totalEmp: number; status: string };
export type DsnOrg = { label: string; amount: number; hint: string };
export type DsnEvent = { name: string; kind: string; start: string; end: string; deadline: string; overdue: boolean };
export type DsnPrep = {
  due: string; employeesRows: DsnEmployee[]; contributions: { code: string; label: string; base: number; sal: number; emp: number }[]; orgs: DsnOrg[]; events: DsnEvent[];
  blockers: string[]; warnings: string[]; totals: { gross: number; netTaxable: number; pas: number; net: number };
};
export function dsnPrep(i: DsnInput): DsnPrep {
  const slips = i.slips.filter((s) => s.snapshot.gross > 0 || s.snapshot.exemptTotal > 0), blockers: string[] = [], warnings: string[] = [];
  const notValidated = slips.filter((s) => s.status !== "validated");
  if (!slips.length) blockers.push("Aucun bulletin sur ce mois : rien à déclarer (une DSN « néant » reste à déposer si vous avez des salariés).");
  if (notValidated.length) blockers.push(`${notValidated.length} bulletin(s) non validé(s) : ${notValidated.map((s) => s.name).join(", ")}. Validez-les dans l'onglet Paie avant de transmettre les données.`);
  if (slips.some((s) => s.snapshot.stale)) blockers.push("Taux de paie périmés pour cette année : bulletins à recalculer après mise à jour des taux.");
  if (!/^\d{14}$/.test(i.employer.siret.replace(/\s/g, ""))) blockers.push("SIRET de l'établissement absent ou invalide (14 chiffres) : à corriger dans les paramètres de l'entreprise.");
  if (!i.settings.ape) warnings.push("Code APE non renseigné (paramètres de paie).");
  if (!i.settings.urssaf) warnings.push("Numéro d'employeur URSSAF non renseigné (paramètres de paie).");
  if (!(i.settings.atRate > 0)) warnings.push("Taux AT/MP non renseigné : la cotisation accident du travail sera fausse.");
  const ids = new Map((i.identities ?? []).map((x) => [x.employeeId, x]));
  for (const s of slips) {
    const x = ids.get(s.employeeId), gaps = x ? dsnIdentityGaps({ ...x, ssn: x.ssn || s.ssn }) : s.ssn ? [] : ["numéro de sécurité sociale"];
    if (gaps.length) warnings.push(`${s.name} : à compléter dans son dossier salarié pour la DSN - ${gaps.join(", ")}.`);
  }
  const rows: DsnEmployee[] = slips.map((s) => ({ name: s.name, ssn: s.ssn, emploi: s.snapshot.employee.emploi, category: CATEGORY_LABEL[s.snapshot.employee.category], hireDate: s.snapshot.employee.hireDate, hours: `${s.snapshot.hoursWorked} ${s.snapshot.unit}`, gross: s.snapshot.gross, netTaxable: s.snapshot.netTaxable, pasRate: s.snapshot.pasRate, pas: s.snapshot.pas, netToPay: s.snapshot.netToPay, totalSal: s.snapshot.totalSal, totalEmp: s.snapshot.totalEmp, status: s.status === "validated" ? "Validé" : s.status === "draft" ? "Brouillon" : "Calcul en direct" }));
  const byCode = new Map<string, { code: string; label: string; base: number; sal: number; emp: number }>();
  for (const s of slips) for (const c of s.snapshot.contributions) { const k = c.code === "EXTRA" ? `${c.code}${c.label}` : c.code, r = byCode.get(k) ?? { code: c.code, label: c.label, base: 0, sal: 0, emp: 0 }; r.base = round2(r.base + c.base); r.sal = round2(r.sal + c.amountSal); r.emp = round2(r.emp + c.amountEmp); byCode.set(k, r); }
  const grp = (g: string[]) => round2(slips.reduce((t, s) => t + s.snapshot.contributions.filter((c) => g.includes(c.group)).reduce((u, c) => u + c.amountSal + c.amountEmp, 0), 0));
  const orgs: DsnOrg[] = [
    { label: "URSSAF (cotisations de Sécurité sociale, CSG/CRDS)", amount: grp(["urssaf", "csg"]), hint: "Sécurité sociale, allocations familiales, chômage, AT/MP, FNAL, CSA, formation, CSG/CRDS, nets de la réduction générale." },
    { label: "Retraite complémentaire (Agirc-Arrco)", amount: grp(["retraite"]), hint: "Retraite complémentaire, CEG, CET (part salarié + employeur)." },
    { label: "Prévoyance, mutuelle et autres", amount: grp(["prevoyance"]), hint: "Selon l'organisme désigné par votre contrat de prévoyance et de mutuelle." },
    { label: "Autres organismes", amount: grp(["caisse"]), hint: "Cotisations appelées à part par d'autres organismes, le cas échéant." },
    { label: "Prélèvement à la source (reversé aux impôts via la DSN)", amount: round2(slips.reduce((t, s) => t + s.snapshot.pas, 0)), hint: "Retenu sur le net des salariés." },
  ];
  const events: DsnEvent[] = i.absences.filter((a) => (a.kind === "maladie" || a.kind === "accident_travail") && a.start.slice(0, 7) <= i.period && a.end.slice(0, 7) >= i.period).map((a) => { const dl = signalDeadline(a.start); return { name: a.name, kind: ABSENCE_LABEL[a.kind], start: a.start, end: a.end, deadline: dl, overdue: dl < i.today }; });
  const sum = (f: (s: DsnSlip) => number) => round2(slips.reduce((t, s) => t + f(s), 0));
  return { due: dsnDueDate(i.period, i.employees >= 50), employeesRows: rows, contributions: [...byCode.values()], orgs, events, blockers, warnings, totals: { gross: sum((s) => s.snapshot.gross), netTaxable: sum((s) => s.snapshot.netTaxable), pas: sum((s) => s.snapshot.pas), net: sum((s) => s.snapshot.netToPay) } };
}

export const DSN_STEPS = [
  { t: "Vérifiez les bulletins du mois", d: "Tous les bulletins doivent être validés (onglet Paie). Les points bloquants ci-dessous doivent être à zéro avant de transmettre quoi que ce soit." },
  { t: "Déposez vous-même sur net-entreprises.fr", d: "Le dirigeant dépose la DSN sur net-entreprises.fr (inscription préalable de l'entreprise, avec le SIRET). Dès l'inscription, vérifiez sur le site quel mode de dépôt est proposé pour votre cas : le dépôt peut exiger un fichier produit par un logiciel de paie compatible DSN, ou permettre une saisie en ligne selon votre profil. LENK OS ne génère pas ce fichier : il fournit les chiffres et identités à reporter. Alternatives : votre expert-comptable comme tiers déclarant, ou un service simplifié de l'Urssaf (par exemple Tese ; éligibilité à vérifier, notamment avec votre caisse de congés payés du bâtiment)." },
  { t: "Transmettez les données de cette fiche", d: "Envoyez à la personne qui dépose la fiche PDF « Préparation DSN » et le livre de paie (onglet Comptabilité > Paie & obligations) : identité, rémunérations, cotisations et montants par organisme sont prêts." },
  { t: "Faites contrôler le fichier avant dépôt", d: "Si un fichier DSN est préparé par un outil, l'outil gratuit DSN-VAL (à télécharger sur net-entreprises.fr) permet de le tester. Une erreur de code ou de caractère peut rendre le fichier inutilisable." },
  { t: "Déposez avant la date limite", d: "Avant le 15 du mois suivant la paie (le 5 à partir de 50 salariés ; jour ouvré suivant si la date tombe un week-end ou un jour férié). Le dépôt se fait par établissement (SIRET)." },
  { t: "Consultez le compte rendu", d: "Après le dépôt, consultez les comptes rendus sur net-entreprises.fr : en cas d'anomalie bloquante, corrigez et redéposez rapidement. Contact : 0 806 800 700 (Net-Entreprises, tarif non surtaxé)." },
  { t: "Payez les cotisations à la même échéance", d: "Le règlement des cotisations suit le calendrier de la DSN (prélèvement ou virement selon le mode choisi avec chaque organisme). Les montants par organisme sont donnés ci-dessous à titre de préparation ; les montants appelés font foi." },
  { t: "Signalez les événements dans les délais", d: "Un arrêt de travail (maladie, accident) se signale sous 5 jours ouvrés. Une fin de contrat se signale aussi et donne lieu à une attestation à remettre au salarié (AER). Ces signalements sont indépendants de la DSN mensuelle." },
];
export const DSN_PENALTIES = "Sanctions indicatives (service-public.fr) : non-dépôt 20,02 € par salarié ; retard 60 € par salarié et par mois de retard ; salarié omis 60 € par salarié et par mois ; données de paie erronées 40,05 € par salarié.";

const e = (v: number) => `${v.toFixed(2).replace(".", ",")} EUR`;
export async function buildDsnSheet(p: DsnPrep, i: DsnInput): Promise<Uint8Array> {
  const label = `${i.period.slice(5)}/${i.period.slice(0, 4)}`, doc = await PackDoc.create(`${i.employer.name} - Preparation DSN ${label}`, false);
  doc.banner("Preparation de la DSN mensuelle", `${i.employer.name} - SIRET ${i.employer.siret} - paie ${label} - a deposer avant le ${fd(p.due)}`);
  doc.paragraph("Document de preparation genere par LENK OS. Il ne constitue pas une DSN : le depot est effectue sur net-entreprises.fr par le logiciel de paie, l'expert-comptable ou le service simplifie utilise.", 9);
  if (p.blockers.length) { doc.section("Points bloquants"); p.blockers.forEach((b) => doc.paragraph(`- ${b}`, 9)); }
  if (p.warnings.length) { doc.section("Points a verifier"); p.warnings.forEach((b) => doc.paragraph(`- ${b}`, 9)); }
  doc.section("Etablissement");
  doc.kv([["Raison sociale", i.employer.name], ["SIRET", i.employer.siret], ["Adresse", i.employer.address || "a renseigner"], ["Code APE", i.settings.ape || "a renseigner"], ["N° employeur URSSAF", i.settings.urssaf || "a renseigner"], ["Convention collective", i.settings.convention], ["Effectif", String(i.employees)]]);
  doc.section("Salaries et remunerations du mois");
  doc.table([{ key: "n", label: "Salarie", w: 14 }, { key: "s", label: "N° Secu", w: 15 }, { key: "e", label: "Emploi", w: 11 }, { key: "g", label: "Brut", w: 9, align: "right" }, { key: "i", label: "Net imp.", w: 9, align: "right" }, { key: "p", label: "PAS", w: 8, align: "right" }, { key: "x", label: "Net a payer", w: 10, align: "right" }], p.employeesRows.map((r) => ({ n: r.name, s: r.ssn || "manquant", e: r.emploi, g: e(r.gross), i: e(r.netTaxable), p: `${e(r.pas)} (${r.pasRate} %)`, x: e(r.netToPay) })), { total: { n: "Total", s: "", e: "", g: e(p.totals.gross), i: e(p.totals.netTaxable), p: e(p.totals.pas), x: e(p.totals.net) }, fs: 7.5, empty: "Aucun bulletin." });
  doc.section("Cotisations du mois (tous salaries)");
  doc.table([{ key: "l", label: "Cotisation", w: 30 }, { key: "b", label: "Base", w: 10, align: "right" }, { key: "s", label: "Part salarie", w: 10, align: "right" }, { key: "m", label: "Part patronale", w: 10, align: "right" }], p.contributions.map((c) => ({ l: c.label, b: e(c.base), s: c.sal ? e(c.sal) : "", m: c.emp ? e(c.emp) : "" })), { fs: 7.5 });
  doc.section("Montants a regler par organisme (estimation)");
  doc.table([{ key: "o", label: "Organisme", w: 28 }, { key: "a", label: "Montant", w: 12, align: "right" }, { key: "h", label: "Contenu", w: 36 }], p.orgs.map((o) => ({ o: o.label, a: e(o.amount), h: o.hint })), { fs: 7.5 });
  if (p.events.length) { doc.section("Signalements d'arret de travail"); doc.table([{ key: "n", label: "Salarie", w: 16 }, { key: "k", label: "Motif", w: 18 }, { key: "d", label: "Du / au", w: 18 }, { key: "l", label: "Signaler avant", w: 12 }], p.events.map((x) => ({ n: x.name, k: x.kind, d: `${fd(x.start)} - ${fd(x.end)}`, l: fd(x.deadline) })), { fs: 8 }); }
  doc.section("Pas a pas");
  DSN_STEPS.forEach((s, k) => doc.paragraph(`${k + 1}. ${s.t} - ${s.d}`, 8.5));
  doc.paragraph(DSN_PENALTIES, 8);
  return doc.save();
}
