import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download } from "lucide-react";
import { getPayrollDossier } from "@/lib/payroll.functions";
import { buildPayrollDossierPdf, daysUntil, obligations, payrollBook, payrollChecks, payrollCsv, type DossierInput } from "@/lib/payroll-dossier";
import { downloadBlob } from "@/lib/ledger-export";
import { isSociete } from "@/lib/accounting";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { Panel, Status } from "./ui";

const fr = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fdate = (d: string) => d.split("-").reverse().join("/");
const todayStr = () => new Date().toISOString().slice(0, 10);

/** Onglet « Paie & obligations » de la comptabilité : ce qui est à jour, ce qui reste à faire, calendrier, livre de paie et exports pour le comptable. */
export function PayrollDossier({ company, year }: { company: Company; year: number }) {
  const read = useServerFn(getPayrollDossier);
  const q = useQuery({ queryKey: ["payroll-dossier", company.id, year], queryFn: () => read({ data: { companyId: company.id, year } }) });
  if (q.isPending) return <p role="status">Chargement…</p>;
  if (q.error || !q.data) return <p role="alert" className="text-sm text-destructive">Dossier de paie indisponible.</p>;
  const d = q.data, today = todayStr(), input: DossierInput = { year, settings: d.settings, yearValidated: d.yearValidated, slips: d.slips, employees: d.employees, workedMonths: d.workedMonths, absencesWithoutPayslip: 0 };
  const checks = payrollChecks(input, today), book = payrollBook(d.slips);
  const kind = company.tax_regime === "ei_reel" ? "ei" : company.tax_regime === "societe_is" ? "societe" : "micro";
  const obs = obligations({ today, societe: isSociete(company), kind, tvaReel: company.tva_regime === "reel", periodicity: company.tva_periodicity ?? null, dueDay: company.tva_due_day ?? null, employees: d.employees.length });
  const download = (name: string, text: string) => downloadBlob(text, name, "text/csv;charset=utf-8");
  const pdf = async () => { const b = await buildPayrollDossierPdf(input, d.company, today, obs); downloadBlob(b as BlobPart, `Dossier_paie_${year}.pdf`, "application/pdf"); };
  const bad = checks.filter((c) => !c.ok).length;
  return (
    <div className="space-y-6">
      <Panel title="Ce qui est à jour, ce qui reste à faire" subtitle={bad ? `${bad} point(s) à traiter avant de remettre le dossier au comptable.` : "Tout est à jour : le dossier peut être remis à l'expert-comptable."}
        actions={<div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => void pdf()}><Download className="mr-1 h-4 w-4" />Dossier PDF</Button>{payrollCsv(d.slips, year).map((f) => <Button key={f.name} size="sm" variant="outline" onClick={() => download(f.name, f.text)}><Download className="mr-1 h-4 w-4" />{f.name.startsWith("08") ? "Livre de paie CSV" : "Cotisations CSV"}</Button>)}</div>}>
        <ul className="divide-y text-sm">{checks.map((c) => <li key={c.label} className="flex items-start gap-3 p-3"><Status tone={c.ok ? "success" : "warning"}>{c.ok ? "OK" : "À faire"}</Status><div><div className="font-medium">{c.label}</div><div className="text-xs text-muted-foreground">{c.detail}</div></div></li>)}</ul>
        <p className="border-t p-3 text-xs text-muted-foreground">Compléter : <Link to="/paie" className="underline">onglet Paie</Link> (bulletins, absences, fiches salariés, paramètres).</p>
      </Panel>
      <Panel title="Calendrier des obligations" subtitle="Dates générales à confirmer selon votre situation ; LENK OS ne dépose pas à votre place.">
        <ul className="divide-y text-sm">{obs.map((o) => { const n = o.due ? daysUntil(o.due, today) : null; return <li key={o.id} className="p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{o.label}</span><span className="text-sm">{o.due ? <>{fdate(o.due)} {n !== null && <span className={n <= 15 ? "font-semibold text-warning" : "text-muted-foreground"}>({n <= 0 ? "aujourd'hui" : `dans ${n} j`})</span>}</> : "-"}</span></div><div className="text-xs text-muted-foreground">{o.recurring}. {o.note}</div></li>; })}</ul>
      </Panel>
      <Panel title={`Livre de paie ${year}`} subtitle="Bulletins validés (figés) et brouillons ; les mois sans bulletin restent estimés dans le FEC.">
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="p-3">Mois</th><th className="p-3 text-right">Bulletins validés</th><th className="p-3 text-right">Brut</th><th className="p-3 text-right">Cot. salariales</th><th className="p-3 text-right">Cot. patronales</th><th className="p-3 text-right">PAS</th><th className="p-3 text-right">Net à payer</th><th className="p-3 text-right">Coût employeur</th></tr></thead><tbody>
          {book.length === 0 && <tr><td className="p-3 text-muted-foreground" colSpan={8}>Aucun bulletin enregistré sur cet exercice.</td></tr>}
          {book.map((r) => <tr key={r.period} className="border-b last:border-0"><td className="p-3">{r.period.slice(5)}/{r.period.slice(0, 4)}</td><td className="p-3 text-right">{r.validated} / {r.slips}</td><td className="p-3 text-right">{fr(r.gross)}</td><td className="p-3 text-right">{fr(r.totalSal)}</td><td className="p-3 text-right">{fr(r.totalEmp)}</td><td className="p-3 text-right">{fr(r.pas)}</td><td className="p-3 text-right">{fr(r.net)}</td><td className="p-3 text-right">{fr(r.cost)}</td></tr>)}
        </tbody></table></div>
      </Panel>
    </div>
  );
}
