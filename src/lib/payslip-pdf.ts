import { PackDoc } from "./pack-pdf";
import { CATEGORY_LABEL, type Payslip } from "./payroll";

const e = (n: number) => `${n.toFixed(2).replace(".", ",")}`;
const pct = (n: number) => (n ? `${n.toFixed(3).replace(/\.?0+$/, "").replace(".", ",")} %` : "");
const fd = (d: string) => (d ? d.split("-").reverse().join("/") : "");

/** Bulletin de paie PDF avec les mentions obligatoires (art. R3243-1 du Code du travail). Filigrane « brouillon » tant que non validé. */
export async function buildPayslipPdf(s: Payslip, status: "draft" | "validated"): Promise<Uint8Array> {
  const doc = await PackDoc.create(`${s.employer.name} - Bulletin de paie ${s.period} - ${s.employee.name}`);
  doc.banner(`Bulletin de paie - ${fd(s.periodStart)} au ${fd(s.periodEnd)}`, status === "draft" ? "BROUILLON - non validé, ne pas remettre au salarié" : `Bulletin validé - ${s.employer.name}`);
  doc.section("Employeur et salarié");
  doc.kv([
    ["Employeur", `${s.employer.name} - ${s.employer.address}`], ["SIRET / APE", `${s.employer.siret} / ${s.employer.ape || "à renseigner"}`],
    ["Organisme de recouvrement (URSSAF)", s.employer.urssaf || "à renseigner"], ["Convention collective", s.employer.convention],
    ["Salarié", s.employee.name], ["Emploi / classification", `${s.employee.emploi || "à renseigner"} - ${CATEGORY_LABEL[s.employee.category]}${s.employee.coefficient ? ` - coeff. ${s.employee.coefficient}` : ""}`],
    ["Date d'entrée", fd(s.employee.hireDate) || "à renseigner"], ["N° de sécurité sociale", s.employee.ssn || "à renseigner"],
  ]);
  doc.section("Rémunération");
  doc.table([{ key: "l", label: "Désignation", w: 9 }, { key: "q", label: "Nombre", w: 2, align: "right" }, { key: "r", label: "Taux", w: 2, align: "right" }, { key: "a", label: "Montant", w: 2.5, align: "right" }],
    s.earnings.map((l) => ({ l: l.label, q: l.qty ? `${l.qty}${l.unit}` : "", r: l.rate ? e(l.rate) : "", a: e(l.amount) })), { total: { l: "SALAIRE BRUT", q: "", r: "", a: e(s.gross) }, empty: "Aucune rémunération sur la période." });
  if (s.informative.length) s.informative.forEach((t) => doc.paragraph(`- ${t}`, 8.5));
  doc.section("Cotisations et contributions sociales");
  doc.table([{ key: "l", label: "Cotisation", w: 7 }, { key: "b", label: "Base", w: 2, align: "right" }, { key: "rs", label: "Taux sal.", w: 1.6, align: "right" }, { key: "as", label: "Part salarié", w: 2, align: "right" }, { key: "re", label: "Taux pat.", w: 1.6, align: "right" }, { key: "ae", label: "Part patronale", w: 2.2, align: "right" }],
    s.contributions.map((c) => ({ l: c.label, b: e(c.base), rs: pct(c.rateSal), as: c.amountSal ? e(c.amountSal) : "", re: pct(c.rateEmp), ae: c.amountEmp ? e(c.amountEmp) : "" })), { total: { l: "TOTAL DES COTISATIONS", b: "", rs: "", as: e(s.totalSal), re: "", ae: e(s.totalEmp) }, fs: 7.5 });
  doc.section("Net à payer");
  const kv: [string, string][] = [["Net avant impôt sur le revenu", `${e(s.netBeforeTax)} EUR`]];
  s.exempt.forEach((x) => kv.push([`+ ${x.label} (non soumis à cotisations)`, `${e(x.amount)} EUR`]));
  kv.push([`Net imposable (base du prélèvement à la source)`, `${e(s.netTaxable)} EUR`], [`Prélèvement à la source (taux ${pct(s.pasRate) || "0 %"})`, `- ${e(s.pas)} EUR`], ["NET A PAYER", `${e(s.netToPay)} EUR`], ...(s.retenues ?? []).map((r): [string, string] => [`- Retenue : ${r.label}`, `${e(r.amount)} EUR`]), ...((s.retenues ?? []).length ? [["NET PAYE AU SALARIE", `${e(s.netPaid ?? s.netToPay)} EUR`] as [string, string]] : []), ["Date de paiement", s.paymentDate ? fd(s.paymentDate) : "à renseigner (bulletin à recalculer)"], ["Coût total employeur", `${e(s.employerCost)} EUR`]);
  doc.kv(kv);
  doc.section("Congés et cumuls");
  doc.kv([["Congés payés acquis (cumul période de référence)", `${s.conges.acquired} j`], ["Congés payés pris", `${s.conges.taken} j`], ["Solde de congés", `${s.conges.balance} j`], ["Cumul brut de l'année", `${e(s.cumul.gross)} EUR`], ["Cumul net imposable de l'année", `${e(s.cumul.netTaxable)} EUR`]]);
  if (s.warnings.length) { doc.section("Points à vérifier avant validation"); s.warnings.forEach((w) => doc.paragraph(`- ${w}`, 8.5)); }
  doc.paragraph(`Taux appliqués : ${s.rates.label} (vérifiés le ${fd(s.rates.verifiedOn)}).`, 8);
  doc.paragraph("Dans votre intérêt, conservez ce bulletin de paie sans limitation de durée. Bulletin préparé par LENK OS à partir du pointage, des absences et des taux de cotisation renseignés ; il doit être contrôlé par l'employeur et, au besoin, par son expert-comptable.", 8, undefined);
  return doc.save();
}
