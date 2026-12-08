/**
 * Dossier « paie & obligations » pour l'expert-comptable : calendrier des obligations, contrôles de mise à jour,
 * livre de paie mensuel (bulletins validés / brouillons / mois estimés) et exports (CSV, PDF). Fonctions pures.
 */
import { round2 } from "./accounting";
import { PackDoc } from "./pack-pdf";
import { dueDateOf, periodOf, type Periodicity } from "./tva-declaration";
import { ratesFor, type Payslip, type PayrollSettings, type RateSet } from "./payroll";

export type Obligation = { id: string; label: string; due: string | null; recurring: string; note: string; scope: "tous" | "societe" | "paie" | "tva" };
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const pad = (n: number) => String(n).padStart(2, "0");
const fd = (d: string) => d.split("-").reverse().join("/");

export type ObligationInput = { today: string; societe: boolean; kind: "micro" | "ei" | "societe"; tvaReel: boolean; periodicity: string | null; dueDay: number | null; employees: number };
/** Prochaine échéance de chaque obligation courante (dates générales : à confirmer selon votre situation). */
export function obligations(i: ObligationInput): Obligation[] {
  const y = Number(i.today.slice(0, 4)), out: Obligation[] = [];
  const nextOf = (dates: string[]) => dates.filter((d) => d >= i.today).sort()[0] ?? null;
  if (i.employees > 0) {
    const day = i.employees >= 50 ? 5 : 15, months: string[] = [];
    for (const yy of [y, y + 1]) for (let m = 1; m <= 12; m++) months.push(`${yy}-${pad(m)}-${pad(day)}`);
    out.push({ id: "dsn", label: "Déclaration sociale nominative (DSN) et paiement des cotisations", due: nextOf(months), recurring: `Le ${day} de chaque mois (pour la paie du mois précédent)`, note: "LENK OS prépare les bulletins mais ne génère pas la DSN : à déposer via net-entreprises ou votre comptable. Elle déclare aussi le prélèvement à la source.", scope: "paie" });
  }
  if (i.tvaReel && i.periodicity) {
    const dates: string[] = [];
    for (const yy of [y - 1, y, y + 1]) {
      if (i.periodicity === "annuelle_simplifiee") { const d = dueDateOf("ca12", `${yy}-12-31`, null); if (d) dates.push(d); }
      else { const per = i.periodicity as Periodicity, n = per === "mensuelle" ? 12 : 4; for (let k = 1; k <= n; k++) { const d = dueDateOf("ca3", periodOf(per, yy, k).to, i.dueDay); if (d) dates.push(d); } }
    }
    out.push({ id: "tva", label: i.periodicity === "annuelle_simplifiee" ? "Déclaration annuelle de TVA (CA12)" : "Déclaration de TVA (CA3)", due: nextOf(dates), recurring: i.periodicity === "mensuelle" ? "Chaque mois" : i.periodicity === "trimestrielle" ? "Chaque trimestre" : "Chaque année", note: "Voir l'onglet « Déclaration de TVA » : montants préremplis et guide pas à pas.", scope: "tva" });
  }
  if (i.societe) {
    out.push({ id: "is-acompte", label: "Acompte d'impôt sur les sociétés", due: nextOf([`${y}-03-15`, `${y}-06-15`, `${y}-09-15`, `${y}-12-15`, `${y + 1}-03-15`]), recurring: "15 mars, 15 juin, 15 septembre, 15 décembre", note: "Dû seulement si l'IS de l'exercice précédent dépasse 3 000 €. Calcul fait par le comptable.", scope: "societe" });
    out.push({ id: "is-solde", label: "Solde d'impôt sur les sociétés", due: nextOf([`${y}-05-15`, `${y + 1}-05-15`]), recurring: "15 mai (exercice clos le 31 décembre)", note: "À calculer et comptabiliser par l'expert-comptable.", scope: "societe" });
  }
  const liasse = (yy: number) => dueDateOf("ca12", `${yy - 1}-12-31`, null);
  out.push({ id: "liasse", label: "Liasse fiscale (résultat) et déclaration de résultats", due: nextOf([liasse(y), liasse(y + 1)].filter((d): d is string => !!d)), recurring: "2e jour ouvré suivant le 1er mai (exercice clos le 31/12)", note: i.kind === "micro" ? "Micro-entreprise : déclaration de chiffre d'affaires, pas de liasse." : "Établie par l'expert-comptable à partir du FEC validé. Elle comprend aussi la déclaration DAS2 si vous avez versé plus de 1 200 € d'honoraires.", scope: "tous" });
  if (i.societe) out.push({ id: "approbation", label: "Approbation des comptes et dépôt au greffe", due: nextOf([`${y}-06-30`, `${y + 1}-06-30`]), recurring: "Dans les 6 mois suivant la clôture ; dépôt dans le mois (2 mois par voie électronique)", note: "Affectation du résultat décidée par l'assemblée (SARL/SAS) ; procès-verbal à conserver.", scope: "societe" });
  out.push({ id: "cfe", label: "Cotisation foncière des entreprises (CFE)", due: nextOf([`${y}-06-15`, `${y}-12-15`, `${y + 1}-06-15`]), recurring: "Acompte 15 juin (si plus de 3 000 €), solde 15 décembre", note: "Avis sur impots.gouv.fr (espace professionnel).", scope: "tous" });
  out.push({ id: "taux", label: "Mise à jour annuelle des taux de paie (PASS, SMIC, cotisations)", due: `${y + 1}-01-01`, recurring: "Chaque 1er janvier (SMIC aussi au 1er juin selon l'inflation)", note: "Les taux sont chargés par date dans LENK OS ; le bulletin refuse la validation si l'année n'est pas à jour.", scope: "paie" });
  return out.sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
}
export const daysUntil = (due: string, today: string) => Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);

export type DossierSlip = { employeeId: string; name: string; period: string; status: "draft" | "validated"; snapshot: Payslip };
export type DossierInput = {
  year: number; settings: PayrollSettings; yearValidated: boolean; slips: DossierSlip[];
  employees: { id: string; name: string; ssn: string; emploi: string; hireDate: string; pasRate: number }[];
  workedMonths: { period: string; employees: number }[]; absencesWithoutPayslip: number; rateSets?: RateSet[] | undefined;
};
export type Check = { label: string; ok: boolean; detail: string };
/** Contrôles « tout est à jour ? » avant de remettre le dossier au comptable. */
export function payrollChecks(i: DossierInput, today: string): Check[] {
  const validated = new Set(i.slips.filter((s) => s.status === "validated").map((s) => s.period));
  const pending = i.workedMonths.filter((m) => !validated.has(m.period) && m.period < today.slice(0, 7)).map((m) => m.period);
  const drafts = i.slips.filter((s) => s.status === "draft");
  const lastPeriod = `${i.year}-12`, rs = ratesFor(lastPeriod, i.rateSets);
  const missingProfile = i.employees.filter((e) => !e.ssn || !e.emploi || !e.hireDate);
  const warn = i.slips.filter((s) => s.snapshot.warnings.length).length;
  return [
    { label: "Mois travaillés avec bulletins validés", ok: pending.length === 0, detail: pending.length ? `Mois à valider : ${pending.map((p) => `${p.slice(5)}/${p.slice(0, 4)}`).join(", ")} (écritures de paie encore estimées depuis le pointage).` : i.workedMonths.length ? "Tous les mois pointés jusqu'au mois dernier ont leurs bulletins validés." : "Aucun pointage sur l'exercice." },
    { label: "Aucun bulletin en brouillon", ok: drafts.length === 0, detail: drafts.length ? `${drafts.length} bulletin(s) à contrôler et valider.` : "Aucun brouillon en attente." },
    { label: "Fiches salariés complètes (n° de sécurité sociale, emploi, date d'entrée)", ok: missingProfile.length === 0, detail: missingProfile.length ? `À compléter : ${missingProfile.map((e) => e.name).join(", ")}.` : `${i.employees.length} salarié(s) complet(s).` },
    { label: "Paramètres de l'entreprise (code APE, n° URSSAF, taux AT/MP)", ok: !!i.settings.ape && !!i.settings.urssaf && i.settings.atRate > 0, detail: [!i.settings.ape && "code APE", !i.settings.urssaf && "n° employeur URSSAF", !(i.settings.atRate > 0) && "taux AT/MP (notification CARSAT)"].filter(Boolean).join(", ") ? `Manquants : ${[!i.settings.ape && "code APE", !i.settings.urssaf && "n° employeur URSSAF", !(i.settings.atRate > 0) && "taux AT/MP (notification CARSAT)"].filter(Boolean).join(", ")}.` : "Renseignés." },
    { label: `Taux de paie ${i.year} chargés`, ok: !rs.stale && !rs.before, detail: rs.stale ? `Les taux ${i.year} ne sont pas encore publiés dans LENK OS.` : rs.before ? "Exercice antérieur à 2026 : taux non chargés." : `${rs.set.label}, vérifiés le ${fd(rs.set.verifiedOn)}.` },
    { label: "Bulletins sans point d'attention", ok: warn === 0, detail: warn ? `${warn} bulletin(s) comportent des points à vérifier (voir le détail du bulletin).` : "Aucun avertissement." },
    { label: "Exercice", ok: true, detail: i.yearValidated ? "Exercice validé : paie figée." : "Exercice non validé : la paie reste modifiable (réouverture d'un bulletin avec motif)." },
  ];
}

export type BookRow = { period: string; slips: number; validated: number; gross: number; totalSal: number; totalEmp: number; exempt: number; pas: number; net: number; cost: number };
export function payrollBook(slips: DossierSlip[]): BookRow[] {
  const m = new Map<string, BookRow>();
  for (const s of slips) { const r = m.get(s.period) ?? { period: s.period, slips: 0, validated: 0, gross: 0, totalSal: 0, totalEmp: 0, exempt: 0, pas: 0, net: 0, cost: 0 }; const x = s.snapshot; r.slips++; r.validated += s.status === "validated" ? 1 : 0; r.gross = round2(r.gross + x.gross); r.totalSal = round2(r.totalSal + x.totalSal); r.totalEmp = round2(r.totalEmp + x.totalEmp); r.exempt = round2(r.exempt + x.exemptTotal); r.pas = round2(r.pas + x.pas); r.net = round2(r.net + x.netToPay); r.cost = round2(r.cost + x.employerCost); m.set(s.period, r); }
  return [...m.values()].sort((a, b) => a.period.localeCompare(b.period));
}
const q = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const n = (v: number) => v.toFixed(2).replace(".", ",");
const csv = (head: string[], rows: (string | number)[][]) => `﻿${[head.map(q).join(";"), ...rows.map((r) => r.map(q).join(";"))].join("\r\n")}\r\n`;
export function payrollCsv(slips: DossierSlip[], year: number) {
  const s = [...slips].sort((a, b) => a.period.localeCompare(b.period) || a.name.localeCompare(b.name));
  return [
    { name: `08_livre_de_paie_${year}.csv`, text: csv(["Période", "Salarié", "État", "Heures/jours", "Brut", "Cotisations salariales", "Cotisations patronales", "Indemnités non soumises", "Net imposable", "PAS", "Net à payer", "Coût employeur", "Taux appliqués"], s.map((x) => [x.period, x.name, x.status === "validated" ? "Validé" : "Brouillon", x.snapshot.hoursWorked, n(x.snapshot.gross), n(x.snapshot.totalSal), n(x.snapshot.totalEmp), n(x.snapshot.exemptTotal), n(x.snapshot.netTaxable), n(x.snapshot.pas), n(x.snapshot.netToPay), n(x.snapshot.employerCost), x.snapshot.rates?.label ?? ""])) },
    { name: `09_cotisations_detail_${year}.csv`, text: csv(["Période", "Salarié", "Code", "Cotisation", "Base", "Taux salarié %", "Part salarié", "Taux patronal %", "Part patronale"], s.flatMap((x) => x.snapshot.contributions.map((c) => [x.period, x.name, c.code, c.label, n(c.base), String(c.rateSal).replace(".", ","), n(c.amountSal), String(c.rateEmp).replace(".", ","), n(c.amountEmp)]))) },
  ];
}
const e = (v: number) => `${v.toFixed(2).replace(".", ",")} EUR`;
export async function buildPayrollDossierPdf(i: DossierInput, company: { name: string; siret: string }, today: string, obs: Obligation[]): Promise<Uint8Array> {
  const doc = await PackDoc.create(`${company.name} - Dossier paie et obligations ${i.year}`, false);
  doc.banner("Dossier paie et obligations", `${company.name} - SIRET ${company.siret} - exercice ${i.year} - genere le ${fd(today)} avec LENK OS`);
  doc.section("Contrôles avant remise au comptable");
  doc.checks(payrollChecks(i, today));
  const book = payrollBook(i.slips);
  doc.section("Livre de paie mensuel");
  const tot = book.reduce((t, r) => ({ gross: t.gross + r.gross, sal: t.sal + r.totalSal, emp: t.emp + r.totalEmp, pas: t.pas + r.pas, net: t.net + r.net, cost: t.cost + r.cost }), { gross: 0, sal: 0, emp: 0, pas: 0, net: 0, cost: 0 });
  doc.table([{ key: "p", label: "Mois", w: 8 }, { key: "b", label: "Bulletins", w: 8, align: "right" }, { key: "g", label: "Brut", w: 12, align: "right" }, { key: "s", label: "Cot. sal.", w: 12, align: "right" }, { key: "m", label: "Cot. pat.", w: 12, align: "right" }, { key: "a", label: "PAS", w: 10, align: "right" }, { key: "n", label: "Net a payer", w: 12, align: "right" }, { key: "c", label: "Cout empl.", w: 12, align: "right" }],
    book.map((r) => ({ p: `${r.period.slice(5)}/${r.period.slice(0, 4)}`, b: `${r.validated}/${r.slips} valides`, g: e(r.gross), s: e(r.totalSal), m: e(r.totalEmp), a: e(r.pas), n: e(r.net), c: e(r.cost) })), { total: { p: "Total", b: "", g: e(tot.gross), s: e(tot.sal), m: e(tot.emp), a: e(tot.pas), n: e(tot.net), c: e(tot.cost) }, empty: "Aucun bulletin sur l'exercice.", fs: 7.5 });
  doc.section("Calendrier des obligations");
  doc.table([{ key: "d", label: "Prochaine date", w: 12 }, { key: "l", label: "Obligation", w: 38 }, { key: "r", label: "Rythme", w: 30 }], obs.map((o) => ({ d: o.due ? fd(o.due) : "-", l: o.label, r: o.recurring })), { fs: 8 });
  doc.section("Limites et responsabilités");
  for (const t of ["Les bulletins sont calcules par LENK OS a partir du pointage, des absences et des taux en vigueur (voir le livre de paie pour le jeu de taux applique a chaque bulletin). L'employeur controle et valide ; l'expert-comptable verifie.", "La DSN, la liasse fiscale, l'impot sur les societes, les provisions et l'approbation des comptes ne sont pas generes par LENK OS.", "Les taux proviennent de sources publiques recoupees (service-public.fr, CAPEB, PRO BTP, FFB) et doivent etre valides avant la premiere paie."]) doc.paragraph(`- ${t}`, 9);
  return doc.save();
}
