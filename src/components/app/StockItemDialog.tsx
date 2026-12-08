import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { moveStock, saveManualExpense, saveStockItem } from '@/lib/operations.functions';
import { STOCK_TRADES } from '@/lib/expense-validation';
import { stockTrades, filterByTrades } from '@/lib/trades';
import { thresholdOf } from '@/lib/stock-alerts';
import { readPurchases } from '@/lib/stock-purchases';
import { supabase } from '@/integrations/supabase/client';
import type { BusinessRow, Company } from '@/types/btp';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const UNITS = ['u', 'm', 'ml', 'm²', 'm³', 'kg', 'g', 'L', 'sac', 'rouleau', 'boîte', 'carton', 'palette', 'lot', 'paire', 'jeu', 'tonne', 'barre'];
const det = (r: BusinessRow | undefined, k: string) => { const d = r?.details; const v = d && typeof d === 'object' && !Array.isArray(d) ? (d as Record<string, unknown>)[k] : undefined; return typeof v === 'string' || typeof v === 'number' ? String(v) : ''; };
const today = () => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date());
const num = (v: FormDataEntryValue | null) => { const t = String(v ?? '').trim().replace(',', '.'); return t === '' ? null : Number(t); };
const txt = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

/** Fiche article complète : identification, achat, stock initial, emplacement, seuil d'alerte. Création ou modification. */
export function StockItemDialog({ company, item, projects, movements = [], open, onClose }: { company: Company; item?: BusinessRow | undefined; projects: BusinessRow[]; movements?: BusinessRow[]; open: boolean; onClose: () => void }) {
  const save = useServerFn(saveStockItem), move = useServerFn(moveStock), expense = useServerFn(saveManualExpense), qc = useQueryClient();
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [asExpense, setAsExpense] = useState(false), [key, setKey] = useState(() => crypto.randomUUID());
  const editing = Boolean(item), isNew = !item, purchases = [...readPurchases(item?.details)].reverse(), itemMoves = movements.filter(m => item && m['inventory_id'] === item.id);
  async function openDoc(path: string, name: string) { const r = await supabase.storage.from('company-documents').createSignedUrl(path, 300, { download: name || true }); if (r.error || !r.data) { setError('Justificatif introuvable ou inaccessible.'); return; } window.open(r.data.signedUrl, '_blank', 'noopener'); }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); setError('');
    const price = num(f.get('price')), qty = num(f.get('qty')), threshold = num(f.get('threshold'));
    if ([price, qty, threshold].some(v => v !== null && !Number.isFinite(v))) { setError('Un nombre saisi est invalide.'); setBusy(false); return; }
    let createdId = item?.id ?? '';
    try {
      const row = await save({ data: { companyId: company.id, ...(item ? { id: item.id } : {}), name: txt(f, 'name'), category: txt(f, 'category'), notes: txt(f, 'notes'), reference: txt(f, 'reference'), brand: txt(f, 'brand'), supplier: txt(f, 'supplier'), unit: txt(f, 'unit'), location: txt(f, 'location'), barcode: txt(f, 'barcode'), unitPriceHt: price, alertThreshold: threshold } });
      createdId = row.id;
      if (isNew && qty !== null && qty > 0) {
        const where = txt(f, 'project') || null, date = txt(f, 'date') || today(), bl = txt(f, 'bl'), supplier = txt(f, 'supplier');
        try {
          if (asExpense && price !== null && price > 0) await expense({ data: { companyId: company.id, name: txt(f, 'name'), supplier, category: 'Matériaux', projectId: where, amount: Math.round(qty * price * 100) / 100, vatRate: Number(f.get('vat')) as 0 | 5.5 | 10 | 20, date, timesheetId: null, inventoryId: createdId, stockQuantity: qty, toProject: where !== null, notes: bl ? `BL/facture ${bl}` : '' } });
          else await move({ data: { companyId: company.id, inventoryId: createdId, projectId: where, quantity: qty, key, notes: bl ? `Stock initial · BL/facture ${bl}` : 'Stock initial' } });
        } catch (err) { await qc.invalidateQueries({ queryKey: ['business', company.id] }); setError(`Article créé, mais l’entrée en stock a échoué : ${err instanceof Error ? err.message : 'erreur'}. Faites-la depuis « Entrée / sortie ».`); setBusy(false); return; }
      }
      await qc.invalidateQueries({ queryKey: ['business', company.id] }); setKey(crypto.randomUUID()); setAsExpense(false); onClose();
    } catch (err) { setError(err instanceof Error ? err.message : 'Enregistrement impossible'); } finally { setBusy(false); }
  }
  const field = (name: string, label: string, props: React.ComponentProps<typeof Input> = {}) => <div className="space-y-1"><Label htmlFor={`si-${name}`}>{label}</Label><Input id={`si-${name}`} name={name} {...props}/></div>;
  return <Dialog open={open} onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{editing ? `Fiche article · ${item?.name}` : 'Nouvel article'}</DialogTitle></DialogHeader>
    {editing && <section aria-label="Historique de l’article" className="space-y-3 rounded-lg border bg-muted/30 p-3 text-sm">
      <div className="flex flex-wrap gap-x-6 gap-y-1"><span>Quantité en stock : <strong>{item?.quantity ?? 0}{det(item, 'unit') ? ` ${det(item, 'unit')}` : ''}</strong></span>{det(item, 'lastSupplier') && <span>Dernier fournisseur : <strong>{det(item, 'lastSupplier')}</strong></span>}{det(item, 'lastUnitPriceHt') && <span>Dernier prix : <strong>{det(item, 'lastUnitPriceHt')} € HT</strong></span>}</div>
      <div><h3 className="mb-1 font-semibold">Achats (informations lues sur les factures)</h3>{purchases.length === 0 ? <p className="text-muted-foreground">Aucune facture rattachée à cet article. Dès qu’une facture est lue par l’IA, ses informations apparaissent ici.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="text-muted-foreground"><tr><th className="py-1 pr-2">Date</th><th className="pr-2">Fournisseur</th><th className="pr-2">N° facture</th><th className="pr-2">Désignation facturée</th><th className="pr-2 text-right">Qté</th><th className="pr-2 text-right">Prix HT</th><th className="pr-2 text-right">Total HT</th><th></th></tr></thead><tbody>{purchases.map(p => <tr key={p.id} className="border-t"><td className="py-1 pr-2">{p.date}</td><td className="pr-2">{p.supplier || '—'}</td><td className="pr-2">{p.invoiceNumber || '—'}</td><td className="pr-2">{p.designation}</td><td className="pr-2 text-right">{p.quantity}{p.unit ? ` ${p.unit}` : ''}</td><td className="pr-2 text-right">{p.unitPriceHt.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}</td><td className="pr-2 text-right">{p.totalHt.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}</td><td>{p.documentPath ? <Button type="button" variant="ghost" size="sm" onClick={() => void openDoc(p.documentPath!, p.fileName)}>Voir la facture</Button> : null}</td></tr>)}</tbody></table></div>}</div>
      {itemMoves.length > 0 && <details><summary className="cursor-pointer font-semibold">Mouvements de stock ({itemMoves.length})</summary><ul className="mt-1 space-y-0.5 text-xs">{itemMoves.map(m => <li key={m.id}>{String(m['entry_date'] ?? m.created_at ?? '').slice(0, 10)} · {m.category} · {m.quantity}{m.notes ? ` · ${m.notes}` : ''}</li>)}</ul></details>}
    </section>}
    <form key={item?.id ?? 'new'} className="space-y-5" onSubmit={submit}>
      <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-2 text-sm font-semibold">Identification</legend>
        <div className="sm:col-span-2">{field('name', 'Désignation *', { required: true, defaultValue: item?.name ?? '', placeholder: 'ex. Tube multicouche Ø16 couronne 50 m' })}</div>
        <div className="space-y-1"><Label htmlFor="si-category">Type de produit *</Label><select id="si-category" name="category" className="native-select w-full" defaultValue={item?.category ?? STOCK_TRADES[0]}>{filterByTrades([...STOCK_TRADES], stockTrades(company.trade_keys, item?.category ? [String(item.category)] : []), c => c).map(c => <option key={c}>{c}</option>)}</select></div>
        {field('reference', 'Référence / code article', { defaultValue: det(item, 'reference'), placeholder: 'Réf. fournisseur ou interne' })}
        {field('brand', 'Marque / fabricant', { defaultValue: det(item, 'brand') })}
        {field('barcode', 'Code-barres (EAN)', { defaultValue: det(item, 'barcode'), inputMode: 'numeric' })}
      </fieldset>
      <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-2 text-sm font-semibold">Achat</legend>
        {field('supplier', 'Fournisseur', { defaultValue: det(item, 'lastSupplier'), placeholder: 'ex. Aubade, Point P, Cedeo' })}
        <div className="space-y-1"><Label htmlFor="si-unit">Unité</Label><select id="si-unit" name="unit" className="native-select w-full" defaultValue={det(item, 'unit') || 'u'}>{[...new Set([det(item, 'unit') || 'u', ...UNITS])].map(u => <option key={u}>{u}</option>)}</select></div>
        {field('price', 'Prix d’achat HT par unité (€)', { type: 'number', min: '0', step: '0.01', defaultValue: det(item, 'lastUnitPriceHt') })}
        {isNew && <div className="space-y-1"><Label htmlFor="si-date">Date d’achat / réception</Label><Input id="si-date" name="date" type="date" defaultValue={today()}/></div>}
      </fieldset>
      {isNew && <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-2 text-sm font-semibold">Quantité reçue (stock initial)</legend>
        {field('qty', 'Quantité', { type: 'number', min: '0', step: '0.01', placeholder: '0 = fiche seule, sans stock' })}
        <div className="space-y-1"><Label htmlFor="si-project">Reçu où ?</Label><select id="si-project" name="project" className="native-select w-full"><option value="">Dépôt</option>{projects.map(p => <option key={p.id} value={p.id}>Chantier · {p.name}</option>)}</select></div>
        {field('bl', 'N° bon de livraison / facture', {})}
        <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" className="mt-1" checked={asExpense} onChange={e => setAsExpense(e.target.checked)}/><span>Enregistrer aussi cet achat dans mes dépenses (quantité × prix HT). À décocher si la dépense est déjà saisie ou si c’est du stock existant.</span></label>
        {asExpense && <div className="space-y-1"><Label htmlFor="si-vat">TVA</Label><select id="si-vat" name="vat" className="native-select w-full" defaultValue={company.tva_regime === 'franchise' ? '0' : '20'}>{[0, 5.5, 10, 20].map(v => <option key={v} value={v}>{v} %</option>)}</select></div>}
        <p className="text-xs text-muted-foreground sm:col-span-2">La quantité entre dans le journal des mouvements (non modifiable ensuite). Pour la faire évoluer : bouton « Entrée / sortie ».</p>
      </fieldset>}
      <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-2 text-sm font-semibold">Rangement et alerte</legend>
        {field('location', 'Emplacement', { defaultValue: det(item, 'location'), placeholder: 'ex. Dépôt allée 2, camion Renault, étagère B' })}
        {field('threshold', 'Seuil d’alerte stock bas', { type: 'number', min: '0', step: '0.01', defaultValue: item ? thresholdOf(item.details) ?? '' : '', placeholder: 'M’alerter quand il en reste…' })}
        <div className="space-y-1 sm:col-span-2"><Label htmlFor="si-notes">Notes / description</Label><textarea id="si-notes" name="notes" rows={3} className="w-full rounded-md border bg-background px-3 py-2 text-sm" defaultValue={item?.notes ?? ''} placeholder="Dimensions, coloris, conditionnement, particularités…"/></div>
      </fieldset>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <Button disabled={busy}>{busy ? 'Enregistrement…' : editing ? 'Enregistrer la fiche' : 'Créer l’article'}</Button>
    </form></DialogContent></Dialog>;
}
