import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { listBusiness } from '@/lib/btp.functions';
import { labourTotals } from '@/lib/operations';
import type { Company } from '@/types/btp';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Kpi, KpiGrid, Panel } from './ui';
import { eur } from '@/lib/fmt';
import { useBankBalance } from './useBankBalance';
export function OperationalSummary({ company }: { company: Company }) {
  const list = useServerFn(listBusiness), bank = useBankBalance(company); const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const expenses = useQuery({ queryKey: ['business', company.id, 'expenses'], queryFn: () => list({ data: { companyId: company.id, table: 'expenses' } }), refetchInterval: 30_000, refetchOnWindowFocus: true });
  const employees = useQuery({ queryKey: ['business', company.id, 'employees'], queryFn: () => list({ data: { companyId: company.id, table: 'employees' } }), refetchInterval: 30_000, refetchOnWindowFocus: true });
  const timesheets = useQuery({ queryKey: ['business', company.id, 'timesheets'], queryFn: () => list({ data: { companyId: company.id, table: 'timesheets' } }), refetchInterval: 30_000, refetchOnWindowFocus: true });
  const rows = (expenses.data ?? []).filter(r => !r['timesheet_id'] && String(r['spent_on'] ?? '').startsWith(month));
  const grouped = rows.reduce<Record<string, number>>((s, r) => { const key = r.category || 'Autre'; s[key] = (s[key] ?? 0) + Number(r.amount_ht ?? 0); return s; }, {});
  const labour = labourTotals(employees.data ?? [], timesheets.data ?? [], month);
  const pendingLabour = labour.reduce((s, r) => s + r.pending, 0);
  const total = rows.reduce((s, r) => s + Number(r.amount_ht ?? 0), 0);
  return <div className="mt-6"><div className="mb-4 max-w-xs"><Label htmlFor="operating-month">Période d’exploitation</Label><Input id="operating-month" type="month" value={month} onChange={e => setMonth(e.target.value)}/></div>{expenses.error || employees.error || timesheets.error ? <p role="alert">Les coûts d’exploitation n’ont pas pu être chargés.</p> : <><KpiGrid><Kpi label="Dépenses enregistrées HT du mois" value={eur(total)}/><Kpi label="Main-d’œuvre calculée du mois" value={eur(labour.reduce((s, r) => s + r.cost, 0))}/><Kpi label="Main-d’œuvre non payée" value={eur(pendingLabour)} tone="warning"/><Kpi label="Solde après réserve MO et matelas" value={eur(bank.balance - pendingLabour - company.safety_cushion)} hint="Avant provisions fiscales et autres dettes"/></KpiGrid><Panel title="Répartition des dépenses HT"><div className="divide-y px-4">{Object.entries(grouped).map(([category, amount]) => <div key={category} className="flex justify-between gap-4 py-3 text-sm"><span>{category}</span><span>{eur(amount)} · {total ? (amount / total * 100).toFixed(1) : 0} %</span></div>)}{!rows.length && <p className="py-4 text-sm text-muted-foreground">Aucune dépense sur cette période.</p>}</div></Panel><p className="mt-3 text-xs text-muted-foreground">Les coûts de pointage sont distincts des factures de dépenses. Marquer les heures déjà payées évite une seconde réserve ; ce solde n’est pas une rémunération nette certifiée.</p></>}</div>;
}