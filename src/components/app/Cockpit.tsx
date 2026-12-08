import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { listBusiness } from "@/lib/btp.functions";
import { getProjectCosts } from "@/lib/project-costs.functions";
import { getFiscalRules, getFollowUp } from "@/lib/follow-up.functions";
import { fiscalMonth } from "@/lib/follow-up";
import { computePareFeu, microStatusFor, ruleAt, sumYear, vatStatusFor } from "@/lib/fiscal-pare-feu";
import { costBreakdown, operatingRatios, overrunProjects, type Tone as RatioTone } from "@/lib/dashboard";
import { OwnerAlerts } from "./OwnerAlerts";
import { LowStockAlerts } from "./LowStockAlerts";
import type { Company } from "@/types/btp";
import { DataTable, Gauge, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import { RevenuePanel } from "./RevenuePanel";
import { useBankBalance } from "./useBankBalance";
import { OperationalSummary } from "./OperationalSummary";
import { CompliancePanel } from "./CompliancePanel";
import { FiscalAdvisor } from "./FiscalAdvisor";

const eur = (v: number) => v.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`);
const statusTone = (t: RatioTone) => (t === "good" ? "success" : t === "watch" ? "warning" : t === "bad" ? "danger" : "neutral");
const statusText = (t: RatioTone) => (t === "good" ? "Sain" : t === "watch" ? "À surveiller" : t === "bad" ? "Hors cible" : "Indicatif");

export function Cockpit({ company }: { company: Company }) {
  const list = useServerFn(listBusiness), readCosts = useServerFn(getProjectCosts), readFollow = useServerFn(getFollowUp), readRules = useServerFn(getFiscalRules);
  const year = new Date().getFullYear(), bank = useBankBalance(company);
  // Rafraîchissement automatique : les chiffres suivent les factures et dépenses saisies ailleurs, sans recharger la page.
  const live = { refetchInterval: 30_000, refetchOnWindowFocus: true, staleTime: 0 } as const;
  const invoices = useQuery({ queryKey: ["business", company.id, "invoices"], queryFn: () => list({ data: { companyId: company.id, table: "invoices" } }) , ...live });
  const expenses = useQuery({ queryKey: ["business", company.id, "expenses"], queryFn: () => list({ data: { companyId: company.id, table: "expenses" } }) , ...live });
  const costs = useQuery({ queryKey: ["project-costs", company.id], queryFn: () => readCosts({ data: { companyId: company.id } }) , ...live });
  const follow = useQuery({ queryKey: ["follow-up", company.id], queryFn: () => readFollow({ data: { companyId: company.id } }) , ...live });
  const rules = useQuery({ queryKey: ["fiscal-rules"], queryFn: () => readRules() });

  const loading = invoices.isPending || expenses.isPending || costs.isPending;
  const failed = Boolean(invoices.error || expenses.error || costs.error);
  const ca = (invoices.data ?? []).filter((r) => r["issue_date"] && !["Annulée", "Annulé"].includes(r.status ?? "")).reduce((s, r) => s + Number(r.total_ht ?? 0), 0);
  const labour = (costs.data ?? []).reduce((s, r) => s + Number(r.labour_ht ?? 0), 0);
  const breakdown = costBreakdown(expenses.data ?? [], labour);
  const margin = ca - breakdown.total;
  const ratios = operatingRatios(ca, breakdown);
  const overruns = overrunProjects(costs.data ?? []);

  // Pare-feu fiscal de l'année : mêmes calculs que la page Fiscalité & charges.
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    const rate = Number(follow.data?.declarations.find((d) => d.month === month)?.contribution_rate ?? company.urssaf_rate);
    return fiscalMonth(company.id, month, follow.data?.receipts ?? [], invoices.data ?? [], expenses.data ?? [], rate);
  });
  const totals = sumYear(months);
  const collectedTTC = (follow.data?.receipts ?? []).filter((r) => r.company_id === company.id && r.received_on.startsWith(`${year}-`)).reduce((s, r) => s + Number(r.amount_ttc), 0);
  const pare = computePareFeu({ collectedHT: totals.collectedHT, collectedTTC, contributionRate: company.urssaf_rate, liberatory: company.liberatory_tax, liberatoryRate: company.liberatory_rate, cfeRate: company.cfe_provision_rate, safetyCushion: company.safety_cushion, vatRegime: company.tva_regime, cash: bank.balance });
  const refDate = `${year}-12-31`;
  const vat = vatStatusFor({ revenueHT: totals.collectedHT, vatRegime: company.tva_regime, activity: company.micro_activity, rules: rules.data ?? [], refDate });
  const micro = microStatusFor({ revenueHT: totals.collectedHT, taxRegime: company.tax_regime, activity: company.micro_activity, servicesShare: company.micro_services_share, rules: rules.data ?? [], refDate });
  const alerts = [vat, micro].filter((s) => s.level === "watch" || s.level === "over_base" || s.level === "over_ceiling");

  const v = (n: number) => (failed ? "—" : loading ? "…" : eur(n));
  const rate = ca > 0 ? margin / ca : null;
  return (
    <>
      <PageHeader pole={company.name} title="Cockpit de pilotage" description="Chiffre d’affaires, déboursé, marge et reste à vivre — mis à jour avec vos factures et dépenses." />
      <OwnerAlerts companyId={company.id} />
      <LowStockAlerts companyId={company.id} />
      {failed && <p role="alert" className="mb-4 text-destructive">Les montants n’ont pas pu être chargés.</p>}
      {alerts.map((a) => (
        <div key={a.title} role="alert" className={`mb-3 rounded-lg border p-3 text-sm ${a.level === "watch" ? "border-warning bg-warning-soft" : "border-destructive bg-danger-soft"}`}>
          <strong>{a.title}.</strong> {a.message} <Link to="/fiscalite" className="underline">Voir Fiscalité & charges</Link>
        </div>
      ))}
      {overruns.length > 0 && (
        <div role="alert" className="mb-3 rounded-lg border border-destructive bg-danger-soft p-3 text-sm">
          <strong>Risque de dérapage :</strong> {overruns.map((o) => o.name).join(", ")} {overruns.length > 1 ? "dépassent" : "dépasse"} le budget prévu.
        </div>
      )}
      <RevenuePanel invoices={invoices.data ?? []} loading={invoices.isPending} failed={Boolean(invoices.error)} />
      <KpiGrid>
        <Kpi label="Déboursé sec total" value={v(breakdown.total)} hint={ca > 0 ? `${pct(breakdown.total / ca)} du CA` : "Charges directes chantiers HT"} />
        <Kpi label="Marge brute globale" value={v(margin)} hint={rate === null ? "Taux de marge : —" : `Taux de marge : ${pct(rate)}`} tone={rate !== null && rate < 0.35 ? "warning" : "default"} />
        <Kpi label="Reste à vivre réel" value={follow.isPending ? "…" : eur(pare.leftToLive)} hint={`Après réserves (${eur(pare.totalReserves)}) et matelas`} tone={pare.leftToLive < 0 ? "danger" : "success"} />
      </KpiGrid>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Décomposition du déboursé sec" subtitle="Par composante de coût chantier">
          <DataTable rows={breakdown.rows} cols={[
            { key: "l", label: "Composante", render: (r) => <span title={r.hint}>{r.label}</span> },
            { key: "a", label: "Montant HT", align: "right", render: (r) => eur(r.amount) },
            { key: "s", label: "Part", render: (r) => <Gauge value={r.share} /> },
          ]} foot={<tr><td className="px-3 py-2 font-medium">Total déboursé</td><td className="px-3 py-2 text-right font-medium">{eur(breakdown.total)}</td><td /></tr>} />
        </Panel>
        <Panel title="Ratios d’exploitation" subtitle="Seuils cibles du métier">
          <DataTable rows={ratios} cols={[
            { key: "l", label: "Ratio", render: (r) => <span title={r.note}>{r.label}</span> },
            { key: "v", label: "Valeur", align: "right", render: (r) => pct(r.value) },
            { key: "t", label: "Lecture", render: (r) => r.value === null ? <span className="text-xs text-muted-foreground">—</span> : <Status tone={statusTone(r.tone)}>{statusText(r.tone)}</Status> },
          ]} />
        </Panel>
      </div>

      <div className="mt-6"><Panel title="Synthèse des chantiers" subtitle="Budget, déboursé et marge par affaire">
        {costs.isPending ? <p role="status" className="p-4">Chargement…</p> : costs.error ? <p role="alert" className="p-4">Coûts indisponibles.</p> :
          <DataTable rows={costs.data ?? []} cols={[
            { key: "n", label: "Chantier", render: (r) => r.name },
            { key: "b", label: "Budget HT", align: "right", render: (r) => eur(Number(r.budget_ht ?? 0)) },
            { key: "d", label: "Déboursé HT", align: "right", render: (r) => eur(Number(r.debourse_sec_ht ?? 0)) },
            { key: "r", label: "Budget restant", align: "right", render: (r) => <span className={Number(r.remaining_budget_ht ?? 0) < 0 ? "text-destructive" : ""}>{eur(Number(r.remaining_budget_ht ?? 0))}</span> },
          ]} />}
      </Panel></div>

      <div className="mt-6"><Panel title="Synthèse du pare-feu fiscal" subtitle={`Année ${year} — régime ${company.tva_regime === "franchise" ? "franchise en base (art. 293 B)" : "TVA réelle"}`}>
        <DataTable rows={pare.lines} cols={[
          { key: "l", label: "Poste de réserve", render: (r) => r.label },
          { key: "a", label: "Montant isolé", align: "right", render: (r) => eur(r.amount) },
        ]} foot={<tr><td className="px-3 py-2 font-medium">Total réserves sanctuarisées</td><td className="px-3 py-2 text-right font-medium">{eur(pare.totalReserves)}</td></tr>} />
      </Panel></div>

      <div className="mt-6"><FiscalAdvisor companyId={company.id} /></div>
      <CompliancePanel company={company} />
      <OperationalSummary company={company} />
      <div className="mt-6 flex flex-wrap gap-3">
        <Button asChild><Link to="/fiscalite">Fiscalité & charges</Link></Button>
        <Button asChild variant="outline"><Link to="/clients">Mes clients</Link></Button>
        <Button asChild variant="outline"><Link to="/planificateur">Mes chantiers</Link></Button>
        <Button asChild variant="outline"><Link to="/parametres">Paramètres</Link></Button>
      </div>
    </>
  );
}
