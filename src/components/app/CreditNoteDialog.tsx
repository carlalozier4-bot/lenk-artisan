import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { createCreditNote } from '@/lib/operations.functions';
import { eur } from '@/lib/fmt';
import type { BusinessRow } from '@/types/btp';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const num = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const round = (v: number) => Math.round(v * 100) / 100;

/** Factures émises (hors avoirs) avec ce qu'il reste à créditer. */
export function creditable(rows: BusinessRow[]) {
  return rows.filter(r => r['issue_date'] && r['kind'] !== 'Avoir').map(r => {
    const credited = rows.filter(c => c['credit_for_invoice_id'] === r.id).reduce((s, c) => s + Math.abs(num(c['total_ht'])), 0);
    return { row: r, remaining: round(num(r['total_ht']) - credited) };
  }).filter(x => x.remaining > 0);
}

/** Création d'un avoir (total ou partiel) rattaché à une facture émise : remplace les fenêtres de saisie du navigateur. */
export function CreditNoteDialog({ companyId, rows, invoiceId, open, onClose, onCreated }: { companyId: string; rows: BusinessRow[]; invoiceId: string | null; open: boolean; onClose: () => void; onCreated: (note: BusinessRow) => Promise<void> | void }) {
  const create = useServerFn(createCreditNote);
  const options = creditable(rows);
  const [id, setId] = useState(''), [reason, setReason] = useState(''), [mode, setMode] = useState<'total' | 'partiel'>('total'), [amount, setAmount] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { if (open) { setId(invoiceId ?? ''); setReason(''); setMode('total'); setAmount(''); setError(''); } }, [open, invoiceId]);
  const chosen = options.find(o => o.row.id === id);
  async function submit() {
    if (!chosen) { setError('Choisissez la facture à créditer.'); return; }
    const ht = mode === 'total' ? null : Number(amount.replace(',', '.'));
    if (ht !== null && !(ht > 0 && ht <= chosen.remaining)) { setError(`Montant invalide : entre 0,01 et ${eur(chosen.remaining)} HT.`); return; }
    if (!reason.trim()) { setError('Indiquez le motif de l’avoir (il figure sur le document).'); return; }
    setBusy(true); setError('');
    try { const note = await create({ data: { companyId, id, amountHt: ht, reason: reason.trim() } }) as unknown as BusinessRow; await onCreated(note); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Avoir impossible'); } finally { setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="max-h-[92dvh] overflow-y-auto"><DialogHeader><DialogTitle>Créer un avoir</DialogTitle><DialogDescription>Une facture émise ne se modifie plus : on la corrige ou on l’annule par un avoir, numéroté AV-… et rattaché à la facture.</DialogDescription></DialogHeader>
    <div className="space-y-3">
      <div><Label htmlFor="cn-invoice">Facture à créditer</Label><select id="cn-invoice" className="native-select w-full" value={id} onChange={e => setId(e.target.value)}><option value="">— Choisir une facture émise —</option>{options.map(o => <option key={o.row.id} value={o.row.id}>{String(o.row['number'] ?? o.row.name)} · {o.row.name} · reste {eur(o.remaining)} HT</option>)}</select>{options.length === 0 && <p className="mt-1 text-xs text-muted-foreground">Aucune facture émise à créditer. Émettez d’abord une facture.</p>}</div>
      <fieldset className="space-y-1 text-sm"><legend className="font-medium">Montant</legend>
        <label className="flex items-center gap-2"><input type="radio" checked={mode === 'total'} onChange={() => setMode('total')} />Avoir total{chosen ? ` (${eur(chosen.remaining)} HT : annule la facture)` : ''}</label>
        <label className="flex items-center gap-2"><input type="radio" checked={mode === 'partiel'} onChange={() => setMode('partiel')} />Avoir partiel (remise, erreur sur une ligne…)</label>
        {mode === 'partiel' && <div><Label htmlFor="cn-amount">Montant HT à créditer (€)</Label><Input id="cn-amount" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="ex. 150,00" /></div>}</fieldset>
      <div><Label htmlFor="cn-reason">Motif *</Label><Input id="cn-reason" maxLength={300} value={reason} onChange={e => setReason(e.target.value)} placeholder="Erreur de facturation, remise commerciale, annulation…" /></div>
      <p className="text-xs text-muted-foreground">La TVA est recalculée au même taux que la facture. Le PDF de l’avoir est téléchargé à la création ; la facture d’origine est mise à jour (solde dû réduit).</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2"><Button disabled={busy || !chosen} onClick={() => void submit()}>Créer l’avoir et télécharger le PDF</Button><Button variant="outline" onClick={onClose}>Annuler</Button></div>
    </div></DialogContent></Dialog>;
}
