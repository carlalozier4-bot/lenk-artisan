import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { listBusiness } from '@/lib/btp.functions';
import { clientMessageLinks } from '@/lib/operations';
import { eur } from '@/lib/fmt';
import type { Company, BusinessRow } from '@/types/btp';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DataTable, Status } from './ui';
import { ProjectPortalControls } from './ProjectPortalControls';
import { ClientSpaceControls } from './ClientSpaceControls';

const val = (r: BusinessRow, k: string) => String(r[k] ?? '').trim();

export function ClientSheet({ company, client, onClose, onEdit }: { company: Company; client: BusinessRow | undefined; onClose: () => void; onEdit: (c: BusinessRow) => void }) {
  const list = useServerFn(listBusiness);
  const q = (table: 'quotes' | 'invoices' | 'projects') => useQuery({ queryKey: ['business', company.id, table], queryFn: () => list({ data: { companyId: company.id, table } }), enabled: !!client });
  const quotes = q('quotes'), invoices = q('invoices'), projects = q('projects');
  if (!client) return null;
  const mine = (rows: BusinessRow[] | undefined) => (rows ?? []).filter(r => r['client_id'] === client.id);
  const myQuotes = mine(quotes.data).filter(r => String(r['kind'] ?? 'Devis') !== 'Chiffrage'), myInvoices = mine(invoices.data), myProjects = mine(projects.data);
  const billed = myInvoices.filter(i => i['kind'] !== 'Avoir' && i['issue_date']).reduce((s, i) => s + Number(i.total_ht ?? 0), 0);
  const credited = myInvoices.filter(i => i['kind'] === 'Avoir').reduce((s, i) => s + Number(i.total_ht ?? 0), 0);
  const signed = myQuotes.filter(r => r.status === 'Signé' && r['kind'] !== 'Avenant').reduce((s, r) => s + Number(r.total_ht ?? 0), 0);
  const phone = val(client, 'phone'), email = val(client, 'email');
  const links = clientMessageLinks(phone, `Bonjour ${client.name}, ici ${company.name}.`);
  const fullName = [val(client, 'first_name'), client.name].filter(Boolean).join(' ');
  const line = (label: string, value: string) => <div className="flex justify-between gap-4 border-b py-2 text-sm"><span className="text-muted-foreground">{label}</span><span className="text-right font-medium">{value || '—'}</span></div>;
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto">
      <DialogHeader><DialogTitle>Fiche client · {fullName}</DialogTitle></DialogHeader>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => onEdit(client)}>Modifier la fiche</Button>
        {links && <Button size="sm" variant="outline" asChild><a href={links.whatsapp} target="_blank" rel="noreferrer">WhatsApp</a></Button>}
        {links && <Button size="sm" variant="outline" asChild><a href={links.sms}>SMS</a></Button>}
        {phone && <Button size="sm" variant="outline" asChild><a href={`tel:${phone.replace(/\s/g, '')}`}>Appeler</a></Button>}
        {email && <Button size="sm" variant="outline" asChild><a href={`mailto:${email}`}>Email</a></Button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border p-3"><div className="text-xs text-muted-foreground">Devis signés HT</div><strong>{eur(signed)}</strong></div>
        <div className="rounded-md border p-3"><div className="text-xs text-muted-foreground">Facturé HT (net d’avoirs)</div><strong>{eur(billed + credited)}</strong></div>
        <div className="rounded-md border p-3"><div className="text-xs text-muted-foreground">Chantiers</div><strong>{myProjects.length}</strong></div>
      </div>
      <Tabs defaultValue="infos">
        <TabsList><TabsTrigger value="infos">Coordonnées</TabsTrigger><TabsTrigger value="docs">Devis & factures</TabsTrigger><TabsTrigger value="chantiers">Chantiers & suivi VIP</TabsTrigger></TabsList>
        <TabsContent value="infos" className="mt-4">
          {line('Nom', client.name)}{line('Prénom', val(client, 'first_name'))}{line('Téléphone', phone)}{line('Email', email)}{line('Adresse', val(client, 'address'))}{line('Ville', val(client, 'city'))}{line('SIRET', val(client, 'siret'))}{line('Type', val(client, 'client_type') || 'particulier')}{line('Client VIP', client['vip'] ? 'Oui : suivi privé du chantier' : 'Non')}{line('Majoration matériaux', `${val(client, 'material_markup') || '0'} %`)}{line('Plafond d’encours TTC', client['credit_limit_ttc'] == null ? 'Sans plafond' : eur(Number(client['credit_limit_ttc'])))}{line('Notes', val(client, 'notes'))}
        </TabsContent>
        <TabsContent value="docs" className="mt-4 space-y-4">
          <DataTable rows={myQuotes} cols={[{ key: 'n', label: 'Devis / avenant', render: r => `${String(r['number'] ?? '')} · ${r.name}` }, { key: 'k', label: 'Type', render: r => String(r['kind'] ?? 'Devis') }, { key: 'h', label: 'HT', render: r => eur(Number(r.total_ht ?? 0)) }, { key: 's', label: 'Statut', render: r => <Status>{r.status}</Status> }]}/>
          {myQuotes.length === 0 && <p className="text-sm text-muted-foreground">Aucun devis pour ce client.</p>}
          <DataTable rows={myInvoices} cols={[{ key: 'n', label: 'Facture / avoir', render: r => `${String(r['number'] ?? '')} · ${r.name}` }, { key: 'h', label: 'HT', render: r => eur(Number(r.total_ht ?? 0)) }, { key: 'd', label: 'Échéance', render: r => String(r['due_date'] ?? '—') }, { key: 's', label: 'Statut', render: r => <Status>{r.status}</Status> }]}/>
          {myInvoices.length === 0 && <p className="text-sm text-muted-foreground">Aucune facture pour ce client.</p>}
        </TabsContent>
        <TabsContent value="chantiers" className="mt-4 space-y-3">
          {client && <ClientSpaceControls company={company} clientId={client.id}/>}
          {myProjects.length === 0 && <p className="text-sm text-muted-foreground">Aucun chantier pour ce client. Créez-en un dans « Planificateur » puis rattachez-le à ce client.</p>}
          {myProjects.map(p => <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"><div><div className="font-medium">{p.name}</div><div className="text-xs text-muted-foreground">{String(p['start_date'] ?? '')} → {String(p['end_date'] ?? '')} · {p.status}</div></div><ProjectPortalControls company={company} project={p}/></div>)}
          <p className="text-xs text-muted-foreground">Le portail VIP donne au client un lien privé, valable le temps du chantier (jusqu’à 7 jours après la date de fin prévue), pour suivre l’avancement et voir les photos que vous choisissez de partager. Cochez « Client VIP » dans sa fiche pour le repérer.</p>
        </TabsContent>
      </Tabs>
    </DialogContent>
  </Dialog>;
}
