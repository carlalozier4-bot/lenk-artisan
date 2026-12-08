import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Trash2 } from "lucide-react";
import { listBusiness } from "@/lib/btp.functions";
import { getFollowUp } from "@/lib/follow-up.functions";
import { deleteRecurringCharge, listRecurringCharges, saveRecurringCharge, saveVariableOutflows } from "@/lib/cash-forecast.functions";
import { forecastCash, type RiskLevel } from "@/lib/cash-forecast";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader, Panel, Kpi, KpiGrid, DataTable } from "./ui";
import { eur } from "@/lib/fmt";
import { useBankBalance } from "./useBankBalance";

const RISK: Record<RiskLevel, { label: string; tone: "success" | "warning" | "danger" }> = {
  healthy: { label: "Trésorerie saine", tone: "success" },
  watch: { label: "Vigilance sécurité", tone: "warning" },
  overdraft: { label: "Découvert critique", tone: "danger" },
};

export function CashForecast({ company }: { company: Company }) {
  const list = useServerFn(listBusiness), readFollow = useServerFn(getFollowUp), readCharges = useServerFn(listRecurringCharges);
  const saveCharge = useServerFn(saveRecurringCharge), removeCharge = useServerFn(deleteRecurringCharge), saveVariable = useServerFn(saveVariableOutflows);
  const qc = useQueryClient(), bank = useBankBalance(company);
  const invoices = useQuery({ queryKey: ["business", company.id, "invoices"], queryFn: () => list({ data: { companyId: company.id, table: "invoices" } }) });
  const follow = useQuery({ queryKey: ["follow-up", company.id], queryFn: () => readFollow({ data: { companyId: company.id } }) });
  const charges = useQuery({ queryKey: ["recurring-charges", company.id], queryFn: () => readCharges({ data: { companyId: company.id } }) });
  const [label, setLabel] = useState(""), [amount, setAmount] = useState(""), [error, setError] = useState("");
  const [variable, setVariable] = useState([company.variable_outflow_30, company.variable_outflow_60, company.variable_outflow_90].map(String));

  const loading = invoices.isPending || follow.isPending || charges.isPending || bank.pending;
  const failed = Boolean(invoices.error || follow.error || charges.error);
  const f = forecastCash({
    balance: bank.balance,
    today: new Date().toISOString().slice(0, 10),
    invoices: (invoices.data ?? []).map((r) => ({ id: r.id, status: r.status, issue_date: r["issue_date"] as string | null, due_date: r["due_date"] as string | null, payable_ttc: Number(r["payable_ttc"] ?? 0), total_ttc: Number(r["total_ttc"] ?? 0) })),
    receipts: follow.data?.receipts ?? [],
    charges: charges.data ?? [],
    variableOut: [Number(variable[0]) || 0, Number(variable[1]) || 0, Number(variable[2]) || 0],
    cushion: company.safety_cushion,
  });
  const monthly = (charges.data ?? []).filter((c) => c.active).reduce((s, c) => s + Number(c.monthly_amount), 0);
  const show = (v: string) => (failed ? "—" : loading ? "…" : v);
  const risk = RISK[f.risk];

  async function run(action: () => Promise<unknown>) {
    setError("");
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : "Action impossible"); }
  }
  const refresh = () => qc.invalidateQueries({ queryKey: ["recurring-charges", company.id] });
  function add(e: FormEvent) {
    e.preventDefault();
    const value = Number(amount.replace(",", "."));
    if (!label.trim() || !Number.isFinite(value) || value < 0) { setError("Indiquez un libellé et un montant mensuel."); return; }
    void run(async () => { await saveCharge({ data: { companyId: company.id, label, monthlyAmount: value, active: true } }); setLabel(""); setAmount(""); await refresh(); });
  }

  return (
    <>
      <PageHeader pole={company.name} title="Trésorerie · prévision à 90 jours" description={`Solde de départ ${eur(bank.balance)} ${bank.source === "journal" ? "(journal bancaire : mis à jour à chaque mouvement ou import)" : "(saisi à la main dans Fiscalité & charges — ouvrez un compte dans le Journal bancaire pour le suivre automatiquement)"}. Encaissements = factures émises non soldées, à leur échéance.`} />
      {failed && <p role="alert" className="mb-4 text-destructive">La prévision n’a pas pu être calculée.</p>}
      <KpiGrid>
        <Kpi label="Point bas projeté" value={show(eur(f.lowest.balance))} hint="Plus bas niveau sur 90 jours" />
        <Kpi label="Horizon du point bas" value={show(`À J+${f.lowest.days}`)} />
        <Kpi label="Coussin net" value={show(eur(f.netCushion))} hint={`Au-dessus du matelas de ${eur(company.safety_cushion)}`} tone={f.netCushion < 0 ? "danger" : "success"} />
        <Kpi label="Risque de découvert" value={show(risk.label)} tone={risk.tone} {...(f.overdue > 0 ? { hint: `${eur(f.overdue)} de factures en retard` } : {})} />
      </KpiGrid>
      <Panel title="Projection bancaire" subtitle="Solde cumulé à 30, 60 et 90 jours">
        <DataTable
          rows={[{ key: "now", label: "Aujourd’hui", inflows: 0, out: 0, balance: f.startBalance, risk: undefined as RiskLevel | undefined }, ...f.horizons.map((h) => ({ key: String(h.days), label: `J+${h.days}`, inflows: h.inflows, out: h.fixedOut + h.variableOut, balance: h.balance, risk: h.risk as RiskLevel | undefined }))]}
          cols={[
            { key: "label", label: "Jalon", render: (r) => r.label },
            { key: "in", label: "Encaissements", align: "right", render: (r) => (r.key === "now" ? "—" : eur(r.inflows)) },
            { key: "out", label: "Sorties", align: "right", render: (r) => (r.key === "now" ? "—" : eur(r.out)) },
            { key: "bal", label: "Solde projeté", align: "right", render: (r) => <strong className={r.balance < 0 ? "text-destructive" : ""}>{eur(r.balance)}</strong> },
            { key: "risk", label: "Statut", render: (r) => (r.risk ? RISK[r.risk].label : "Solde actuel") },
          ]}
        />
      </Panel>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Charges fixes mensuelles" subtitle={`Total ${eur(monthly)} par mois`}>
          <DataTable
            rows={charges.data ?? []}
            cols={[
              { key: "label", label: "Poste", render: (r) => r.label },
              { key: "amount", label: "Montant mensuel", align: "right", render: (r) => eur(Number(r.monthly_amount)) },
              { key: "del", label: "", align: "right", render: (r) => <Button type="button" size="icon" variant="ghost" aria-label={`Supprimer ${r.label}`} onClick={() => run(async () => { await removeCharge({ data: { companyId: company.id, id: r.id } }); await refresh(); })}><Trash2 className="h-4 w-4" /></Button> },
            ]}
          />
          <form onSubmit={add} className="flex flex-wrap items-end gap-3 border-t p-4">
            <div className="min-w-40 flex-1"><Label htmlFor="charge-label">Poste (salaires, loyer, assurance…)</Label><Input id="charge-label" className="mt-2" value={label} onChange={(e) => setLabel(e.target.value)} /></div>
            <div className="w-36"><Label htmlFor="charge-amount">Montant mensuel (€)</Label><Input id="charge-amount" className="mt-2" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <Button type="submit">Ajouter</Button>
          </form>
        </Panel>
        <Panel title="Sorties variables prévues" subtitle="Matériaux et sous-traitance à engager, par période de 30 jours">
          <form className="grid gap-3 p-4 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { await saveVariable({ data: { companyId: company.id, d30: Number(variable[0]) || 0, d60: Number(variable[1]) || 0, d90: Number(variable[2]) || 0 } }); await qc.invalidateQueries({ queryKey: ["company"] }); }); }}>
            {["J+30", "J+60", "J+90"].map((name, i) => (
              <div key={name}><Label htmlFor={`variable-${i}`}>{name} (€)</Label><Input id={`variable-${i}`} className="mt-2" type="number" min={0} step="0.01" value={variable[i]} onChange={(e) => setVariable((v) => v.map((x, j) => (j === i ? e.target.value : x)))} /></div>
            ))}
            <div className="sm:col-span-3"><Button type="submit" variant="outline">Enregistrer ces prévisions</Button></div>
          </form>
        </Panel>
      </div>
      {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
      <p className="mt-4 text-xs text-muted-foreground">Prévision indicative : elle ne tient pas compte des paiements clients au-delà de l’échéance, ni des réserves fiscales (voir Fiscalité & charges).</p>
    </>
  );
}
