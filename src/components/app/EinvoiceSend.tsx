import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { ChevronDown, FileCheck2, FileSearch, Mail, RefreshCw, Send } from 'lucide-react';
import { listEinvoiceSubmissions, downloadSentEinvoice, emailInvoiceCopy, pushEinvoice, refreshEinvoice, sendEinvoice } from '@/lib/einvoice.functions';
import { buildTransmissionProof } from '@/lib/einvoice-proof';
import { STATE_LABEL, sendBlockers, type EInvoiceClient, type EInvoiceCompany, type EInvoiceRow } from '@/lib/einvoice';
import type { BusinessRow, Company } from '@/types/btp';
import { Button } from '@/components/ui/button';
import { Status } from './ui';

const s = (v: unknown) => (typeof v === 'string' ? v : '');
/** Envoi d'une facture par la plateforme agréée (B2Brouter) et suivi de son statut. */
export function EinvoiceSend({ company, invoice, client, makeFacturx, makePdf }: { company: Company; invoice: BusinessRow; client: BusinessRow | undefined; makeFacturx?: () => Promise<{ base64: string; fileName: string }>; makePdf?: () => Promise<{ base64: string; fileName: string }> }) {
  const list = useServerFn(listEinvoiceSubmissions), send = useServerFn(sendEinvoice), refresh = useServerFn(refreshEinvoice), push = useServerFn(pushEinvoice), mail = useServerFn(emailInvoiceCopy), sent = useServerFn(downloadSentEinvoice), qc = useQueryClient();
  const q = useQuery({ queryKey: ['einvoice', company.id], queryFn: () => list({ data: { companyId: company.id } }) });
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [mailed, setMailed] = useState('');
  const sub = q.data?.rows.find(r => r.invoice_id === invoice.id);
  const cl: EInvoiceClient | undefined = client ? { id: client.id, name: client.name, siret: s(client['siret']), address: s(client['address']), city: s(client['city']), email: s(client['email']), client_type: s(client['client_type']) } : undefined;
  const row: EInvoiceRow = { number: s(invoice['number']), name: invoice.name, kind: s(invoice['kind']), status: s(invoice.status), issue_date: s(invoice['issue_date']) || null, due_date: s(invoice['due_date']) || null, total_ht: Number(invoice.total_ht ?? 0), vat_amount: Number(invoice['vat_amount'] ?? 0), total_ttc: Number(invoice['total_ttc'] ?? 0), tva_rate: Number(invoice['tva_rate'] ?? 0) };
  const co: EInvoiceCompany = { name: company.name, siret: company.siret, tva_number: company.tva_number, address: company.address, email: company.email, tva_regime: company.tva_regime ?? null };
  const blockers = sendBlockers(co, cl, row), done = Boolean(sub && sub.state !== 'error');
  async function run(fn: () => Promise<unknown>) { setBusy(true); setError(''); try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); } finally { await qc.invalidateQueries({ queryKey: ['einvoice', company.id] }); setBusy(false); } }
  if (q.data && !q.data.configured) return <p className="text-sm text-muted-foreground">Facture électronique : plateforme non configurée.</p>;
  if (q.data && (!q.data.activatedAt || !q.data.dgfipActivatedAt)) {
    return <section aria-label="Activer la facture électronique" className="space-y-2 rounded-lg border border-primary/40 p-3 text-sm">
      <h3 className="font-semibold">Facture électronique{q.data.sandbox ? ' · bac à sable' : ''} : activation requise</h3>
      <p className="text-muted-foreground">Autorisez d’abord la facture électronique dans <Link to="/parametres" className="underline">Paramètres</Link> (bloc « Facture électronique ») : accord du dirigeant, taille de l’entreprise, code d’activité. Vous n’avez rien à faire chez la plateforme.</p>
    </section>;
  }
  return <section aria-label="Facture électronique" className="space-y-2 rounded-lg border p-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Facture électronique (plateforme agréée){q.data?.sandbox ? ' · bac à sable' : ''}</h3>{sub && <Status tone={sub.state === 'error' || sub.state === 'refused' ? 'danger' : sub.state === 'paid' || sub.state === 'accepted' ? 'success' : 'warning'}>{STATE_LABEL[sub.state] ?? sub.state}</Status>}</div>
    {done && sub && <div className="space-y-1 rounded-md border border-success/40 bg-success-soft/40 p-3 text-xs" role="status">
      <p className="flex items-center gap-2 text-sm font-medium"><FileCheck2 className="h-4 w-4 shrink-0 text-success"/>Transmise par facture électronique{q.data?.sandbox ? ' (essai en bac à sable)' : ''}</p>
      <p className="text-muted-foreground">Plateforme B2Brouter · réf. {sub.provider_invoice_id ?? '—'} · {sub.sent_at ? new Date(sub.sent_at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long', timeStyle: 'short' }) : '—'} · statut : {STATE_LABEL[sub.state] ?? sub.state}</p>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(async () => { const pdf = await buildTransmissionProof({ companyName: company.name, siret: company.siret, invoiceNumber: row.number, clientName: cl?.name ?? '', totalTtc: row.total_ttc, platformRef: sub.provider_invoice_id ?? '', sentAt: sub.sent_at, state: sub.state, checkedAt: sub.checked_at, sandbox: Boolean(q.data?.sandbox) }); const url = URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' })), a = document.createElement('a'); a.href = url; a.download = `attestation-transmission-${row.number.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`; a.click(); URL.revokeObjectURL(url); })}><FileCheck2 className="h-4 w-4"/>Télécharger l’attestation de transmission</Button>
    </div>}
    <details className="group rounded-md border bg-muted/20" open={Boolean(sub?.error) || undefined}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <span>Envoyer et suivre cette facture</span>
        <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-2 border-t p-3">
    {q.data?.sandbox && <p className="text-xs text-muted-foreground">Mode test : rien n'est réellement transmis ni envoyé par e-mail.</p>}
    {sub?.error && <p role="alert" className="text-destructive">{sub.error}</p>}
    {!done && blockers.length > 0 && <ul className="list-disc pl-5 text-muted-foreground">{blockers.map(b => <li key={b}>{b}</li>)}</ul>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2">
      {!done && <Button size="sm" disabled={busy || blockers.length > 0} onClick={() => void run(async () => { const f = makePdf ? await makePdf() : null; await send({ data: { companyId: company.id, invoiceId: invoice.id, pdfBase64: f?.base64 ?? null } }); })}><Send className="h-4 w-4"/>{sub?.state === 'error' ? 'Renvoyer' : 'Envoyer par facture électronique'}</Button>}
      {done && sub?.state === 'new' && <Button size="sm" disabled={busy} onClick={() => void run(async () => { const f = makePdf ? await makePdf() : null; await push({ data: { companyId: company.id, invoiceId: invoice.id, pdfBase64: f?.base64 ?? null } }); })}><Send className="h-4 w-4"/>Relancer l’envoi</Button>}
      {makePdf && <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(async () => { const f = done ? { ...(await sent({ data: { companyId: company.id, invoiceId: invoice.id, kind: 'pdf' } })), fileName: `facture-${row.number.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf` } : await makePdf(), bin = atob(f.base64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const url = URL.createObjectURL(new Blob([u], { type: 'application/pdf' })), a = document.createElement('a'); a.href = url; a.download = f.fileName; a.click(); URL.revokeObjectURL(url); })}><FileSearch className="h-4 w-4"/>Télécharger la facture (PDF)</Button>}
      {done && <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(async () => { const f = await sent({ data: { companyId: company.id, invoiceId: invoice.id } }), bin = atob(f.base64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const url = URL.createObjectURL(new Blob([u], { type: f.contentType })); window.open(url, '_blank', 'noopener'); })}><FileSearch className="h-4 w-4"/>Fichier transmis à la plateforme (XML, technique)</Button>}
      {done && <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => refresh({ data: { companyId: company.id, invoiceId: invoice.id } }))}><RefreshCw className="h-4 w-4"/>Actualiser le statut</Button>}
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(async () => { const f = makeFacturx ? await makeFacturx() : null, r = await mail({ data: { companyId: company.id, invoiceId: invoice.id, pdfBase64: f?.base64 ?? null, fileName: f?.fileName ?? 'facture.pdf' } }); setMailed(r.sentTo); })}><Mail className="h-4 w-4"/>M’envoyer la facture Factur-X par e-mail</Button>
    </div>
    {mailed && <p className="text-xs text-muted-foreground" role="status">E-mail envoyé à {mailed}.</p>}
      </div>
    </details>
  </section>;
}
