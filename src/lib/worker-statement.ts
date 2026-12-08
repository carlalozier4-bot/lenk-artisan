/**
 * Décompte mensuel d'un sous-traitant ou d'un extra, à partir de ses journées pointées et contrôlées.
 * Ce n'est PAS un bulletin de paie : l'intervenant se facture lui-même. Le décompte sert à vérifier sa facture
 * (heures, jours, montant HT attendu) avant paiement.
 */
import { round2 } from "./accounting";
import { PackDoc } from "./pack-pdf";

export type StatementDay = { day: string; minutes: number; project: string };
export type StatementInput = {
  period: string; company: string; worker: { name: string; kind: "sous_traitant" | "extra"; siret: string; payMode: "hourly" | "daily" | "fixed"; rateHt: number | null };
  days: StatementDay[]; daysToControl: number;
};
export type Statement = {
  hours: number; days: number; amountHt: number; rateKnown: boolean; basis: string;
  byProject: { project: string; hours: number; days: number; amountHt: number }[]; warnings: string[];
};

const hoursOf = (m: number) => round2(m / 60);
const fd = (d: string) => d.split("-").reverse().join("/");

export function computeStatement(i: StatementInput): Statement {
  const { payMode, rateHt } = i.worker, rate = rateHt ?? 0, rateKnown = rateHt != null && rateHt > 0, warnings: string[] = [];
  const hours = hoursOf(i.days.reduce((t, d) => t + d.minutes, 0)), days = i.days.length;
  const amount = (h: number, dd: number) => round2(payMode === "hourly" ? h * rate : payMode === "daily" ? dd * rate : 0);
  const amountHt = payMode === "fixed" ? (days > 0 ? round2(rate) : 0) : amount(hours, days);
  const projects = new Map<string, { m: number; d: number }>();
  for (const d of i.days) { const k = d.project || "Chantier non renseigné", r = projects.get(k) ?? { m: 0, d: 0 }; r.m += d.minutes; r.d += 1; projects.set(k, r); }
  const byProject = [...projects.entries()].map(([project, r]) => ({ project, hours: hoursOf(r.m), days: r.d, amountHt: payMode === "fixed" ? 0 : amount(hoursOf(r.m), r.d) })).sort((a, b) => a.project.localeCompare(b.project));
  if (!rateKnown) warnings.push("Tarif HT non renseigné sur la fiche : le montant ne peut pas être calculé.");
  if (payMode === "fixed") warnings.push("Tarification au forfait : le montant est le forfait de la fiche, à rapprocher du marché ou du devis signé.");
  if (i.daysToControl > 0) warnings.push(`${i.daysToControl} journée(s) pointée(s) mais pas encore contrôlée(s) : elles ne sont pas comptées.`);
  if (days === 0) warnings.push("Aucune journée contrôlée sur ce mois.");
  const basis = payMode === "hourly" ? `${hours} h × ${rate.toFixed(2).replace(".", ",")} € / h` : payMode === "daily" ? `${days} j × ${rate.toFixed(2).replace(".", ",")} € / j` : "Forfait";
  return { hours, days, amountHt, rateKnown, basis, byProject, warnings };
}

const e = (v: number) => `${v.toFixed(2).replace(".", ",")} EUR`;
export async function buildStatementPdf(i: StatementInput): Promise<Uint8Array> {
  const s = computeStatement(i), label = `${i.period.slice(5)}/${i.period.slice(0, 4)}`;
  const doc = await PackDoc.create(`${i.company} - Decompte ${i.worker.name} ${label}`, false);
  doc.banner(`Decompte d'activite - ${label}`, `${i.worker.name} - ${i.worker.kind === "extra" ? "Extra" : "Sous-traitant"}${i.worker.siret ? ` - SIRET ${i.worker.siret}` : ""} - pour ${i.company}`);
  doc.paragraph("Ce document recapitule les journees pointees et controlees. Il n'est ni un bulletin de paie ni une facture : l'intervenant etablit sa propre facture, qui doit correspondre a ce decompte.", 9);
  if (s.warnings.length) { doc.section("Points a verifier"); s.warnings.forEach((w) => doc.paragraph(`- ${w}`, 9)); }
  doc.section("Journees controlees");
  doc.table([{ key: "d", label: "Date", w: 12 }, { key: "p", label: "Chantier", w: 34 }, { key: "h", label: "Heures", w: 10, align: "right" }], i.days.map((d) => ({ d: fd(d.day), p: d.project || "-", h: `${Math.floor(d.minutes / 60)} h ${String(d.minutes % 60).padStart(2, "0")}` })), { total: { d: "Total", p: `${s.days} jour(s)`, h: `${s.hours} h` }, empty: "Aucune journee controlee." });
  doc.section("Montant attendu");
  doc.kv([["Base de calcul", s.basis], ["Montant HT attendu", s.rateKnown ? e(s.amountHt) : "a calculer (tarif manquant)"]]);
  if (i.worker.kind === "sous_traitant") doc.paragraph("Sous-traitance du batiment : la facture peut relever de l'autoliquidation de la TVA ; a confirmer avec votre comptable.", 8.5);
  return doc.save();
}
