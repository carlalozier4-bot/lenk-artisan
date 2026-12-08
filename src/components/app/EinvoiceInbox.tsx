import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { importReceivedEinvoice, listReceivedEinvoices, refuseReceivedEinvoice } from '@/lib/einvoice.functions';
import type { BusinessRow, Company } from '@/types/btp';
import { Button } from '@/components/ui/button';
import { Panel, Status } from './ui';
import { eur, fdate } from '@/lib/fmt';
import { supabase } from '@/integrations/supabase/client';
import { STOCK_TRADES } from '@/lib/expense-validation';
import { stockTrades, filterByTrades } from '@/lib/trades';
import { guessTrade } from '@/lib/stock-guess';

const CATEGORIES = ['Matériaux', 'Sous-traitance', 'Intérim', 'Engins', 'Locations', 'Transport', 'Charges générales'];
type Choice = { category: string; project: string; stock: boolean; trades: Record<number, string>; skip: Record<number, boolean>; refusing: boolean; reason: string };
/** Factures fournisseurs reçues par voie électronique : « à valider » → dépense (+ entrée en stock) ou refus motivé. */
export function EinvoiceInbox({ company, projects }: { company: Company; projects: BusinessRow[] }) {
  const list = useServerFn(listReceivedEinvoices), save = useServerFn(importReceivedEinvoice), refuse = useServerFn(refuseReceivedEinvoice), qc = useQueryClient();
  const q = useQuery({ queryKey: ['einvoice-received', company.id], queryFn: () => list({ data: { companyId: company.id } }), refetchInterval: 60_000, refetchOnWindowFocus: true });
  const [choice, setChoice] = useState<Record<string, Choice>>({}), [busy, setBusy] = useState(''), [error, setError] = useState('');
  const rows = q.data ?? [];
  if (q.error || rows.length === 0) return null;
  const pending = rows.filter(r => !r.expense_id && !r.refused_at).length;
  const get = (id: string): Choice => choice[id] ?? { category: 'Matériaux', project: '', stock: false, trades: {}, skip: {}, refusing: false, reason: '' };
  const set = (id: string, p: Partial<Choice>) => setChoice(c => ({ ...c, [id]: { ...get(id), ...p } }));
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['einvoice-received', company.id] }), qc.invalidateQueries({ queryKey: ['business', company.id] })]);
  async function validate(r: (typeof rows)[number]) {
    const c = get(r.id); setBusy(r.id); setError('');
    const stock = c.stock ? r.lines.map((l, index) => ({ index, l })).filter(x => Number(x.l.quantity) > 0 && !c.skip[x.index]).map(x => ({ index: x.index, trade: c.trades[x.index] ?? guessTrade(x.l.description) })) : [];
    try { await save({ data: { companyId: company.id, id: r.id, category: c.category, projectId: c.project || null, stock } }); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Enregistrement impossible'); } finally { setBusy(''); }
  }
  async function doRefuse(id: string) {
    setBusy(id); setError('');
    try { await refuse({ data: { companyId: company.id, id, reason: get(id).reason } }); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Refus impossible'); } finally { setBusy(''); }
  }
  async function openFile(path: string, download: boolean, name: string) {
    const { data, error: e } = await supabase.storage.from('company-documents').createSignedUrl(path, 300, download ? { download: name } : undefined);
    if (e || !data) { setError('Fichier indisponible.'); return; }
    window.open(data.signedUrl, '_blank', 'noopener');
  }
  return <div className="mb-5"><Panel title={`Factures fournisseurs reçues par voie électronique${pending ? ` · ${pending} à valider` : ''}`} subtitle="Reçues automatiquement de la plateforme agréée, avant d’être comptées en dépense">
    {error && <p role="alert" className="p-3 text-destructive">{error}</p>}
    <ul className="divide-y">{rows.map(r => { const c = get(r.id), open = !r.expense_id && !r.refused_at, buyable = r.lines.filter(l => Number(l.quantity) > 0);
      return <li key={r.id} className="space-y-3 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><span className="font-medium">{r.supplier || '—'}</span><span className="block text-xs text-muted-foreground">n° {r.number || '—'} · {r.issue_date ? fdate(r.issue_date) : 'date inconnue'}</span></div>
          <div className="text-right">{eur(Number(r.total_ht))} HT<span className="block text-xs text-muted-foreground">{eur(Number(r.total_ttc))} TTC</span></div>
          <div>{r.refused_at ? <Status tone="danger">Refusée</Status> : r.expense_id ? <Status tone="success">Enregistrée en dépense</Status> : r.needs_review ? <span><Status tone="warning">À vérifier</Status><span className="block max-w-56 text-xs text-muted-foreground">{r.needs_review}</span></span> : <Status tone="success">Cohérente</Status>}
            {r.refused_reason && <span className="block max-w-56 text-xs text-muted-foreground">Motif : {r.refused_reason}</span>}</div>
          {r.document_path && <Button size="sm" variant="outline" onClick={() => void openFile(r.document_path!, false, r.document_name ?? 'facture')}>Voir le fichier</Button>}
        </div>
        {open && <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Catégorie" className="native-select w-36" value={c.category} onChange={e => set(r.id, { category: e.target.value })}>{CATEGORIES.map(x => <option key={x}>{x}</option>)}</select>
            <select aria-label="Chantier" className="native-select w-40" value={c.project} onChange={e => set(r.id, { project: e.target.value })}><option value="">Sans chantier</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            {buyable.length > 0 && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.stock} onChange={e => set(r.id, { stock: e.target.checked })}/>Entrer le matériel en stock</label>}
          </div>
          {c.stock && <div className="rounded-md border p-2 text-sm"><p className="mb-2 text-xs text-muted-foreground">Chaque ligne crée ou alimente un article ; vérifiez le corps de métier proposé.</p>
            {r.lines.map((l, i) => Number(l.quantity) > 0 && <div key={i} className="flex flex-wrap items-center gap-2 py-1">
              <input type="checkbox" aria-label={`Entrer « ${l.description} » en stock`} checked={!c.skip[i]} onChange={e => set(r.id, { skip: { ...c.skip, [i]: !e.target.checked } })}/>
              <span className="min-w-40 flex-1">{l.description} <span className="text-xs text-muted-foreground">× {Number(l.quantity)} {l.unit} · {eur(Number(l.unitPriceHt))} HT</span></span>
              <select aria-label="Corps de métier" className="native-select w-44" disabled={!!c.skip[i]} value={c.trades[i] ?? guessTrade(l.description)} onChange={e => set(r.id, { trades: { ...c.trades, [i]: e.target.value } })}>{filterByTrades([...STOCK_TRADES], stockTrades(company.trade_keys, [c.trades[i] ?? guessTrade(l.description)]), t => t).map(t => <option key={t}>{t}</option>)}</select>
            </div>)}</div>}
          {c.refusing ? <div className="flex flex-wrap items-center gap-2">
            <input aria-label="Motif du refus" className="native-input min-w-60 flex-1" placeholder="Motif du refus (transmis au fournisseur)" value={c.reason} onChange={e => set(r.id, { reason: e.target.value })}/>
            <Button size="sm" variant="destructive" disabled={busy === r.id || c.reason.trim().length < 3} onClick={() => void doRefuse(r.id)}>{busy === r.id ? '…' : 'Confirmer le refus'}</Button>
            <Button size="sm" variant="ghost" onClick={() => set(r.id, { refusing: false })}>Annuler</Button></div>
          : <div className="flex gap-2"><Button size="sm" disabled={busy === r.id} onClick={() => void validate(r)}>{busy === r.id ? '…' : c.stock ? 'Enregistrer en dépense + stock' : 'Enregistrer en dépense'}</Button>
            <Button size="sm" variant="outline" onClick={() => set(r.id, { refusing: true })}>Refuser</Button></div>}
        </div>}
      </li>; })}</ul>
  </Panel></div>;
}
