import { useState } from 'react';
import type { BusinessRow } from '@/types/btp';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from './ui';

const D = 86400000;
const t = (v: unknown) => { const d = new Date(String(v ?? '')); return Number.isNaN(d.getTime()) ? null : d.getTime(); };

/** Frise de planning : une barre par chantier daté, et la liste des chantiers encore « à planifier ». */
export function PlanningTimeline({ projects, onOpen, onSchedule, who }: { who?: (p: BusinessRow) => string; projects: BusinessRow[]; onOpen: (p: BusinessRow) => void; onSchedule: (p: BusinessRow, start: string, end: string) => Promise<void> }) {
  const [dates, setDates] = useState<Record<string, { s: string; e: string }>>({}), [busyId, setBusyId] = useState(''), [err, setErr] = useState('');
  const [month, setMonth] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1); });
  const active = projects.filter(p => !['Clôturé'].includes(String(p.status)));
  const dated = active.filter(p => t(p['start_date']) !== null && t(p['end_date']) !== null);
  const undated = active.filter(p => !dated.includes(p));
  const todayD = new Date(new Date().toDateString()).getTime();
  const colors = ['bg-emerald-700', 'bg-amber-600', 'bg-stone-600', 'bg-rose-700', 'bg-violet-700', 'bg-teal-600', 'bg-orange-700', 'bg-lime-800'];
  const colorOf = (id: string) => colors[Array.from(id).reduce((a, c) => a + c.charCodeAt(0), 0) % colors.length]!;
  const first = new Date(month.getFullYear(), month.getMonth(), 1), lead = (first.getDay() + 6) % 7, gridStart = new Date(first.getFullYear(), first.getMonth(), 1 - lead).getTime();
  const weekCount = Math.ceil((lead + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7);
  const weeks = Array.from({ length: weekCount }, (_, w) => {
    const ws = gridStart + w * 7 * D, we = ws + 6 * D;
    const segs = dated.map(p => ({ p, s: t(p['start_date']) ?? 0, e: t(p['end_date']) ?? 0 })).filter(x => x.s <= we && x.e >= ws).sort((a, b) => a.s - b.s || a.e - b.e);
    const laneEnd: number[] = [];
    const placed = segs.map(x => { const cs = Math.max(x.s, ws), ce = Math.min(x.e, we); let lane = laneEnd.findIndex(end => end < cs); if (lane < 0) { lane = laneEnd.length; laneEnd.push(ce); } else laneEnd[lane] = ce; return { ...x, c1: Math.round((cs - ws) / D) + 1, c2: Math.round((ce - ws) / D) + 1, lane, startsHere: x.s >= ws, endsHere: x.e <= we }; });
    return { ws, placed, lanes: Math.max(laneEnd.length, 1) };
  });
  const title = month.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const inMonth = dated.filter(p => (t(p['start_date']) ?? 0) <= new Date(month.getFullYear(), month.getMonth() + 1, 0).getTime() && (t(p['end_date']) ?? 0) >= first.getTime());
  return <Panel title="Planning des chantiers" className="mb-6">
    <div className="mb-3 flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>← Précédent</Button><strong className="min-w-40 text-center text-base capitalize">{title}</strong><Button size="sm" variant="outline" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>Suivant →</Button><Button size="sm" variant="ghost" onClick={() => { const n = new Date(); setMonth(new Date(n.getFullYear(), n.getMonth(), 1)); }}>Aujourd’hui</Button></div>
    <div className="overflow-x-auto"><div className="min-w-[700px] rounded-md border">
      <div className="grid grid-cols-7 border-b bg-muted/40 text-center text-xs font-medium text-muted-foreground">{['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(d => <div key={d} className="py-1.5">{d}</div>)}</div>
      {weeks.map(w => <div key={w.ws} className="relative border-b last:border-b-0">
        <div className="pointer-events-none absolute inset-0 grid grid-cols-7">{Array.from({ length: 7 }, (_, k) => { const day = new Date(w.ws + k * D), out = day.getMonth() !== month.getMonth(), isToday = day.getTime() === todayD; return <div key={k} className={`border-l first:border-l-0 p-1 text-xs ${out ? 'bg-muted/30 text-muted-foreground/60' : ''} ${k >= 5 ? 'bg-muted/20' : ''} ${isToday ? 'bg-primary/10 font-bold text-primary' : ''}`}>{day.getDate()}</div>; })}</div>
        <div className="relative grid grid-cols-7 gap-y-1 px-0 pb-1 pt-6" style={{ minHeight: `${28 + w.lanes * 28}px` }}>
          {w.placed.map(x => <button key={x.p.id} type="button" onClick={() => onOpen(x.p)} title={`${x.p.name}${who?.(x.p) ? ` · ${who(x.p)}` : ''} · ${String(x.p.status)} · ${Number(x.p['progress'] ?? 0)} % · ${new Date(x.s).toLocaleDateString('fr-FR')} → ${new Date(x.e).toLocaleDateString('fr-FR')}`} className={`z-10 mx-0.5 h-6 truncate px-2 text-left text-xs font-medium text-white shadow-sm hover:brightness-110 ${colorOf(x.p.id)} ${x.startsHere ? 'rounded-l-md' : ''} ${x.endsHere ? 'rounded-r-md' : ''}`} style={{ gridColumn: `${x.c1} / ${x.c2 + 1}`, gridRow: x.lane + 1 }}>{x.startsHere || x.c1 === 1 ? x.p.name : '…'}</button>)}
        </div>
      </div>)}
    </div></div>
    {inMonth.length > 0 && <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-2">{inMonth.sort((a, b) => (t(a['start_date']) ?? 0) - (t(b['start_date']) ?? 0)).map(p => <li key={p.id} className="flex items-center gap-2"><span className={`h-3 w-3 shrink-0 rounded-sm ${colorOf(p.id)}`}/><button type="button" className="truncate text-left font-medium hover:underline" onClick={() => onOpen(p)}>{p.name}</button><span className="ml-auto shrink-0 text-xs text-muted-foreground">{new Date(t(p['start_date']) ?? 0).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} → {new Date(t(p['end_date']) ?? 0).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} · {Number(p['progress'] ?? 0)} %{who?.(p) ? ` · ${who(p)}` : ''}</span></li>)}</ul>}
    {dated.length === 0 && <p className="mt-3 text-sm text-muted-foreground">Aucun chantier daté. Planifiez-en un ci-dessous.</p>}
    {err && <p role="alert" className="mt-3 text-sm text-destructive">{err}</p>}
    {undated.length > 0 && <div className="mt-4 space-y-2 rounded-md border border-warning p-3 text-sm"><strong>À planifier ({undated.length})</strong> : choisissez les dates, le chantier s’ajoute à la frise.
      {undated.map(p => { const d = dates[p.id] ?? { s: String(p['start_date'] ?? ''), e: String(p['end_date'] ?? '') }; return <div key={p.id} className="flex flex-wrap items-end gap-2 border-t pt-2">
        <button type="button" className="min-w-40 text-left font-medium text-primary underline-offset-2 hover:underline" onClick={() => onOpen(p)}>{p.name}</button>
        <label className="text-xs">Début<Input type="date" value={d.s} onChange={e => setDates({ ...dates, [p.id]: { ...d, s: e.target.value } })}/></label>
        <label className="text-xs">Fin<Input type="date" value={d.e} min={d.s} onChange={e => setDates({ ...dates, [p.id]: { ...d, e: e.target.value } })}/></label>
        <Button size="sm" disabled={busyId === p.id || !d.s || !d.e || d.e < d.s} onClick={async () => { setBusyId(p.id); setErr(''); try { await onSchedule(p, d.s, d.e); } catch (x) { setErr(x instanceof Error ? x.message : 'Planification impossible'); } finally { setBusyId(''); } }}>Planifier</Button></div>; })}</div>}
  </Panel>;
}
