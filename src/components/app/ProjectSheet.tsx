import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { listBusiness } from '@/lib/btp.functions';
import { convertEstimateToQuote } from '@/lib/operations.functions';
import { listProjectSteps, setProjectStepsDone } from '@/lib/project-steps.functions';
import { clientMessageLinks } from '@/lib/operations';
import { downloadBusinessPDF } from '@/lib/documents';
import { eur } from '@/lib/fmt';
import type { Company, BusinessRow } from '@/types/btp';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DataTable, Status } from './ui';
import { invoiceStatusLabel } from '@/lib/follow-up';
import { ProjectPortalControls } from './ProjectPortalControls';
import { ProjectPhotos } from './SitePhotos';
import { PanelCheckDialog } from './PanelCheckDialog';

const num = (v: unknown) => Number(v ?? 0) || 0;
const days = (a: unknown, b: unknown) => { const x = new Date(String(a ?? '')), y = new Date(String(b ?? '')); return Number.isNaN(x.getTime()) || Number.isNaN(y.getTime()) ? null : Math.round((y.getTime() - x.getTime()) / 86400000) + 1; };
const fr = (v: unknown) => { const d = new Date(String(v ?? '')); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('fr-FR'); };

export function ProjectSheet({ company, project, clients, onClose, onEdit }: { company: Company; project: BusinessRow | undefined; clients: BusinessRow[]; onClose: () => void; onEdit: (p: BusinessRow) => void }) {
  const listSteps = useServerFn(listProjectSteps), setDone = useServerFn(setProjectStepsDone), list = useServerFn(listBusiness), convert = useServerFn(convertEstimateToQuote), qc = useQueryClient();
  const q = (table: 'quotes' | 'invoices' | 'expenses') => useQuery({ queryKey: ['business', company.id, table], queryFn: () => list({ data: { companyId: company.id, table } }), enabled: !!project });
  const quotes = q('quotes'), invoices = q('invoices'), expenses = q('expenses');
  const steps = useQuery({ queryKey: ['project-steps', company.id, project?.id], queryFn: () => listSteps({ data: { companyId: company.id, projectId: String(project?.id) } }), enabled: !!project });
  const [panelOpen, setPanelOpen] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  if (!project) return null;
  const mine = (rows: BusinessRow[] | undefined) => (rows ?? []).filter(r => r['project_id'] === project.id);
  const client = clients.find(c => c.id === project['client_id']);
  const allQ = mine(quotes.data), estimates = allQ.filter(r => r['kind'] === 'Chiffrage'), docs = allQ.filter(r => r['kind'] !== 'Chiffrage');
  const signedBase = docs.filter(r => r['kind'] !== 'Avenant' && r.status === 'Signé').reduce((s, r) => s + num(r.total_ht), 0);
  const signedAv = docs.filter(r => r['kind'] === 'Avenant' && r.status === 'Signé').reduce((s, r) => s + num(r.total_ht), 0);
  const market = signedBase + signedAv;
  const inv = mine(invoices.data);
  const billed = inv.filter(i => i['issue_date'] && i['kind'] !== 'Avoir').reduce((s, i) => s + num(i.total_ht), 0) + inv.filter(i => i['kind'] === 'Avoir').reduce((s, i) => s + num(i.total_ht), 0);
  const exp = mine(expenses.data), spent = exp.reduce((s, e) => s + num(e['amount_ht']), 0);
  const byCat = Object.entries(exp.reduce<Record<string, number>>((m, e) => { const k = String(e['category'] || 'Autres'); m[k] = (m[k] ?? 0) + num(e['amount_ht']); return m; }, {}));
  const budget = market || num(project['budget_ht']);
  const margin = budget - spent, pct = budget ? margin / budget * 100 : 0, target = num(project['target_margin']) || 35;
  const planned = num(project['planned_cost']);
  const dur = days(project['start_date'], project['end_date']);
  const links = clientMessageLinks(String(client?.['phone'] ?? ''), `Bonjour ${client?.name ?? ''}, ici ${company.name}. Point sur votre chantier « ${project.name} » (avancement ${num(project['progress'])} %).`);
  const kpi = (label: string, value: string, tone = '') => <div className="rounded-md border p-3"><div className="text-xs text-muted-foreground">{label}</div><strong className={tone}>{value}</strong></div>;
  const row = (label: string, value: string) => <div className="flex justify-between gap-4 border-b py-2 text-sm"><span className="text-muted-foreground">{label}</span><span className="text-right font-medium">{value || '—'}</span></div>;
  async function toQuote(e: BusinessRow) {
    setBusy(true); setErr(''); setMsg('');
    try {
      const d = await convert({ data: { companyId: company.id, id: e.id } }) as unknown as BusinessRow;
      await qc.invalidateQueries({ queryKey: ['business', company.id, 'quotes'] });
      await downloadBusinessPDF(company, d, 'Devis', client);
      setMsg(`Devis « ${d.name} » créé en brouillon et PDF téléchargé.`);
    } catch (x) { setErr(x instanceof Error ? x.message : 'Transformation impossible'); } finally { setBusy(false); }
  }
  const stepList = steps.data ?? [], stepTotal = stepList.reduce((a, x) => a + x.amount_ht, 0), stepDone = stepList.filter(x => x.done).reduce((a, x) => a + x.amount_ht, 0);
  const stepPct = stepList.length ? Math.round(stepTotal > 0 ? stepDone / stepTotal * 100 : stepList.filter(x => x.done).length / stepList.length * 100) : num(project['progress']);
  async function toggleStep(stepId: string | undefined, done: boolean) {
    setErr('');
    try { await setDone({ data: { companyId: company.id, projectId: project!.id, ...(stepId ? { stepId } : {}), done } }); await Promise.all([steps.refetch(), qc.invalidateQueries({ queryKey: ['business', company.id, 'projects'] })]); }
    catch (x) { setErr(x instanceof Error ? x.message : 'Mise à jour impossible'); }
  }
  return <><Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="max-h-[92dvh] max-w-4xl overflow-y-auto">
      <DialogHeader><DialogTitle>Chantier · {project.name}</DialogTitle></DialogHeader>
      <div className="grid gap-3 sm:grid-cols-4">
        {kpi('Marché HT (devis + avenants signés)', eur(budget))}{kpi('Facturé HT', eur(billed))}{kpi('Dépenses HT', eur(spent))}{kpi('Marge', `${eur(margin)} · ${pct.toFixed(1).replace('.', ',')} %`, budget && pct < target ? 'text-destructive' : 'text-primary')}
      </div>
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}{msg && <p role="status" className="text-sm text-primary">{msg}</p>}
      <Tabs defaultValue="resume">
        <TabsList><TabsTrigger value="resume">Résumé</TabsTrigger><TabsTrigger value="etapes">Étapes ({stepPct} %)</TabsTrigger><TabsTrigger value="chiffrage">Chiffrage</TabsTrigger><TabsTrigger value="devis">Devis & avenants</TabsTrigger><TabsTrigger value="photos">Photos</TabsTrigger><TabsTrigger value="factures">Factures</TabsTrigger><TabsTrigger value="depenses">Dépenses & marge</TabsTrigger><TabsTrigger value="actions">Actions</TabsTrigger></TabsList>
        <TabsContent value="resume" className="mt-4">
          {row('Code', String(project['code'] ?? ''))}{row('Client', client ? `${String(client['first_name'] ?? '')} ${client.name}`.trim() : '')}{row('Adresse du chantier', String(project['address'] ?? ''))}{row('Statut', String(project.status ?? ''))}{row('Début', fr(project['start_date']))}{row('Fin', fr(project['end_date']))}{row('Durée', dur === null ? '—' : `${dur} jour${dur > 1 ? 's' : ''}`)}{row('Avancement', `${stepPct} %${stepList.length ? ' (calculé avec les étapes terminées)' : ''}`)}{row('Reste à facturer HT', eur(Math.max(0, budget - billed)))}{row('Coût prévu', planned ? eur(planned) : '—')}{row('Marge cible', `${target} %`)}{row('Notes', String(project.notes ?? ''))}
        </TabsContent>
        <TabsContent value="etapes" className="mt-4 space-y-3">
          {stepList.length === 0 ? <p className="text-sm text-muted-foreground">Les étapes sont créées automatiquement à partir des lignes du devis signé. Aucune étape pour ce chantier : signez un devis rattaché à ce chantier.</p> : <>
            <div className="h-3 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${stepPct}%` }}/></div>
            <p className="text-sm"><strong>{stepPct} %</strong> d’avancement · {stepList.filter(x => x.done).length}/{stepList.length} étapes terminées · calculé selon le montant de chaque étape</p>
            <div className="space-y-3">{Object.entries(stepList.reduce<Record<string, typeof stepList>>((m, x) => { const g = x.name.includes(' — ') ? x.name.split(' — ')[0]! : x.name; (m[g] ??= []).push(x); return m; }, {})).map(([group, items]) => { const sub = items.length > 1 || items[0]!.name.includes(' — '); const doneN = items.filter(x => x.done).length; return <div key={group} className="rounded-md border"><div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2 text-sm font-semibold"><span>{group}</span>{sub && <span className="text-xs font-normal text-muted-foreground">{doneN}/{items.length} · {eur(items.reduce((a, x) => a + x.amount_ht, 0))} HT</span>}</div><ul className="divide-y">{items.map(x => <li key={x.id}><label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2"><input type="checkbox" className="h-5 w-5 shrink-0" checked={x.done} onChange={e => void toggleStep(x.id, e.target.checked)}/><span className={`flex-1 ${x.done ? 'text-muted-foreground line-through' : 'font-medium'}`}>{x.name.includes(' — ') ? x.name.split(' — ').slice(1).join(' — ') : x.name}</span><span className="shrink-0 text-xs text-muted-foreground">{!sub && `${eur(x.amount_ht)} HT`}{x.done && x.done_at ? ` · fait le ${new Date(x.done_at).toLocaleDateString('fr-FR')}` : ''}</span></label></li>)}</ul></div>; })}</div>
            <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => void toggleStep(undefined, true)}>Tout marquer terminé</Button><Button size="sm" variant="ghost" onClick={() => void toggleStep(undefined, false)}>Tout décocher</Button></div></>}
        </TabsContent>
        <TabsContent value="chiffrage" className="mt-4 space-y-3">
          <DataTable rows={estimates} cols={[{ key: 'n', label: 'Chiffrage', render: r => `${String(r['number'] ?? '')} · ${r.name}` }, { key: 'h', label: 'Vente HT', render: r => eur(num(r.total_ht)) }, { key: 'c', label: 'Déboursé', render: r => eur(num(r['planned_cost'])) }, { key: 'a', label: 'Action', render: r => <Button size="sm" disabled={busy} onClick={() => void toQuote(r)}>Transformer en devis + PDF</Button> }]}/>
          {estimates.length === 0 && <p className="text-sm text-muted-foreground">Aucun chiffrage rattaché à ce chantier. Créez-le dans « Chiffrage chantier » en choisissant ce chantier.</p>}
        </TabsContent>
        <TabsContent value="devis" className="mt-4 space-y-3">
          <DataTable rows={docs} cols={[{ key: 'n', label: 'Référence', render: r => String(r['number'] ?? '') }, { key: 'l', label: 'Libellé', render: r => r.name }, { key: 'k', label: 'Type', render: r => String(r['kind'] ?? 'Devis') }, { key: 'h', label: 'HT', render: r => eur(num(r.total_ht)) }, { key: 's', label: 'Statut', render: r => <Status>{r.status}</Status> }]}/>
          {docs.length === 0 && <p className="text-sm text-muted-foreground">Aucun devis ni avenant sur ce chantier.</p>}
          <p className="text-sm">Devis signés <strong>{eur(signedBase)}</strong> + avenants signés <strong>{eur(signedAv)}</strong> = marché <strong>{eur(market)}</strong> HT</p>
        </TabsContent>
        <TabsContent value="factures" className="mt-4 space-y-3">
          <DataTable rows={inv} cols={[{ key: 'n', label: 'Référence', render: r => String(r['number'] ?? '') }, { key: 'k', label: 'Type', render: r => String(r['kind'] ?? '') }, { key: 'h', label: 'HT', render: r => eur(num(r.total_ht)) }, { key: 'd', label: 'Échéance', render: r => fr(r['due_date']) }, { key: 's', label: 'Statut', render: r => <Status>{invoiceStatusLabel(r)}</Status> }]}/>
          {inv.length === 0 && <p className="text-sm text-muted-foreground">Aucune facture sur ce chantier.</p>}
          <p className="text-sm">Facturé (net d’avoirs) <strong>{eur(billed)}</strong> · reste à facturer <strong>{eur(Math.max(0, budget - billed))}</strong></p>
        </TabsContent>
        <TabsContent value="depenses" className="mt-4 space-y-3">
          <DataTable rows={byCat.map(([k, v]) => ({ id: k, company_id: company.id, name: k, amount: v }) as unknown as BusinessRow)} cols={[{ key: 'c', label: 'Catégorie', render: r => r.name }, { key: 'a', label: 'Dépensé HT', render: r => eur(num((r as unknown as { amount: number }).amount)) }]}/>
          {exp.length === 0 && <p className="text-sm text-muted-foreground">Aucune dépense rattachée à ce chantier.</p>}
          <p className="text-sm">Dépenses <strong>{eur(spent)}</strong>{planned ? <> · coût prévu <strong>{eur(planned)}</strong> · écart <strong className={spent > planned ? 'text-destructive' : 'text-primary'}>{eur(spent - planned)}</strong></> : null} · marge <strong className={budget && pct < target ? 'text-destructive' : 'text-primary'}>{eur(margin)} ({pct.toFixed(1).replace('.', ',')} %)</strong></p>
          {budget > 0 && pct < target && <p className="text-sm text-destructive">Marge sous la cible de {target} %.</p>}
        </TabsContent>
        <TabsContent value="photos" className="mt-4"><ProjectPhotos company={company} projectId={project.id} /></TabsContent>
        <TabsContent value="actions" className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => onEdit(project)}>Modifier le chantier</Button>
          <Button variant="outline" size="sm" onClick={() => setPanelOpen(true)}>Panneau de travail (PDF)</Button>
          {links && <Button variant="outline" size="sm" asChild><a href={links.whatsapp} target="_blank" rel="noreferrer">Prévenir par WhatsApp</a></Button>}
          {links && <Button variant="outline" size="sm" asChild><a href={links.sms}>Prévenir par SMS</a></Button>}
          <ProjectPortalControls company={company} project={project}/>
        </TabsContent>
      </Tabs>
    </DialogContent>
  </Dialog><PanelCheckDialog company={company} project={panelOpen ? project : undefined} client={client} onClose={() => setPanelOpen(false)} /></>;
}
