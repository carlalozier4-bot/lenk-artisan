import { useState } from 'react';
import type { BusinessRow } from '@/types/btp';
import { Button } from '@/components/ui/button';
import { Panel } from './ui';
import { assigneesOf, rowsByEmployee, type PlanAssignment, type PlanEmployee, type PlanProject } from '@/lib/planning-resources';

const colors = ['bg-emerald-700', 'bg-amber-600', 'bg-stone-600', 'bg-rose-700', 'bg-violet-700', 'bg-teal-600', 'bg-orange-700', 'bg-lime-800'];
const colorOf = (id: string) => colors[Array.from(id).reduce((a, c) => a + c.charCodeAt(0), 0) % colors.length]!;

/** Planning par salarié : une ligne par personne, ses chantiers en barres sur le mois ; affectation rapide des chantiers sans salarié. */
export function PlanningByEmployee({ projects, assignments, employees, onAssign, onOpen }: { projects: BusinessRow[]; assignments: PlanAssignment[]; employees: PlanEmployee[]; onAssign: (projectId: string, employeeIds: string[]) => Promise<void>; onOpen: (p: BusinessRow) => void }) {
  const [month, setMonth] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1); });
  const [pick, setPick] = useState<Record<string, string>>({}), [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const plan = projects as unknown as (PlanProject & BusinessRow)[];
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const rows = rowsByEmployee(plan, assignments, employees, month.getFullYear(), month.getMonth());
  const open = plan.filter(p => p.status !== 'Clôturé' && assigneesOf(p, assignments, employees).length === 0);
  const title = month.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const today = new Date(), todayDay = today.getFullYear() === month.getFullYear() && today.getMonth() === month.getMonth() ? today.getDate() : 0;
  async function assign(p: PlanProject) {
    const id = pick[p.id]; if (!id) return; setBusy(p.id); setErr('');
    try { await onAssign(p.id, [...assigneesOf(p, assignments, employees), id]); setPick({ ...pick, [p.id]: '' }); } catch (e) { setErr(e instanceof Error ? e.message : 'Affectation impossible'); } finally { setBusy(''); }
  }
  if (!employees.length) return <Panel title="Planning par salarié"><p className="p-4 text-sm text-muted-foreground">Aucun salarié à afficher. Ajoutez-les dans Salariés (dossiers RH) ou à l’inscription, puis affectez-les à un chantier.</p></Panel>;
  return <Panel title="Planning par salarié" className="mb-6">
    <div className="mb-3 flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>← Précédent</Button><strong className="min-w-40 text-center text-base capitalize">{title}</strong><Button size="sm" variant="outline" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>Suivant →</Button><Button size="sm" variant="ghost" onClick={() => { const n = new Date(); setMonth(new Date(n.getFullYear(), n.getMonth(), 1)); }}>Aujourd’hui</Button></div>
    <div className="overflow-x-auto"><div className="min-w-[860px] rounded-md border text-xs">
      <div className="grid border-b bg-muted/40 font-medium text-muted-foreground" style={{ gridTemplateColumns: `9rem repeat(${days}, minmax(0, 1fr))` }}>
        <div className="px-2 py-1.5">Salarié</div>
        {Array.from({ length: days }, (_, i) => <div key={i} className={`py-1.5 text-center ${i + 1 === todayDay ? 'font-bold text-primary' : ''}`}>{i + 1}</div>)}
      </div>
      {rows.map(r => <div key={r.employee.id} className="grid border-b last:border-b-0" style={{ gridTemplateColumns: `9rem repeat(${days}, minmax(0, 1fr))`, gridAutoRows: '1.6rem' }}>
        <div className="flex items-center px-2 text-sm font-medium" style={{ gridRow: `1 / span ${r.lanes}` }}>{r.employee.name}</div>
        {r.bars.map(b => <button key={b.project.id} type="button" onClick={() => onOpen(b.project as unknown as BusinessRow)} title={`${b.project.name} · du ${b.startDay} au ${b.endDay} ${title}`} className={`${colorOf(b.project.id)} m-0.5 truncate rounded px-1.5 text-left text-[11px] font-medium text-white`} style={{ gridColumn: `${b.startDay + 1} / ${b.endDay + 2}`, gridRow: b.lane + 1 }}>{b.project.name}</button>)}
        {r.bars.length === 0 && <div className="flex items-center px-2 text-muted-foreground" style={{ gridColumn: `2 / ${days + 2}`, gridRow: 1 }}>Disponible ce mois-ci</div>}
      </div>)}
    </div></div>
    {err && <p role="alert" className="mt-3 text-sm text-destructive">{err}</p>}
    {open.length > 0 && <div className="mt-4 space-y-2 rounded-md border border-warning p-3 text-sm"><strong>Chantiers sans salarié ({open.length})</strong> : choisissez qui y travaille.
      {open.map(p => <div key={p.id} className="flex flex-wrap items-center gap-2 border-t pt-2">
        <button type="button" className="min-w-40 text-left font-medium text-primary underline-offset-2 hover:underline" onClick={() => onOpen(p)}>{p.name}</button>
        <span className="text-xs text-muted-foreground">{p.start_date && p.end_date ? `${p.start_date} → ${p.end_date}` : 'À planifier dans l’onglet Par chantier'}</span>
        <select aria-label={`Salarié pour ${p.name}`} className="native-select" value={pick[p.id] ?? ''} onChange={e => setPick({ ...pick, [p.id]: e.target.value })}><option value="">Choisir un salarié</option>{employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
        <Button size="sm" disabled={!pick[p.id] || busy === p.id} onClick={() => void assign(p)}>Affecter</Button>
      </div>)}
    </div>}
    <p className="mt-3 text-xs text-muted-foreground">Pour affecter plusieurs salariés à un chantier : « Modifier » dans la liste des chantiers, rubrique « Salariés affectés ».</p>
  </Panel>;
}
