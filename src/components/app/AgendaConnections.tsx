import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { CalendarDays } from 'lucide-react';
import { Panel } from './ui';
import { Button } from '@/components/ui/button';
import { getCalendarFeed } from '@/lib/calendar-feed.functions';
import type { Company } from '@/types/btp';

/** Abonnement au planning par lien privé (sans compte développeur Google) : le calendrier se met à jour tout seul. */
export function AgendaConnections({ company }: { company: Company }) {
  const feed = useServerFn(getCalendarFeed);
  const [url, setUrl] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const load = async (reset = false) => {
    setBusy(true); setMsg('');
    try { const r = await feed({ data: { companyId: company.id, reset } }); setUrl(r.url); setMsg(reset ? 'Nouveau lien créé : l’ancien ne fonctionne plus, abonnez-vous à nouveau.' : ''); return r.url; }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Lien indisponible'); return ''; }
    finally { setBusy(false); }
  };
  const copy = async () => { const u = url || await load(); if (!u) return; try { await navigator.clipboard.writeText(u); setMsg('Lien copié. Collez-le dans votre agenda.'); } catch { setMsg('Copie impossible : sélectionnez le lien ci-dessus.'); } };
  return <div className="mb-6"><Panel title="Agendas personnels" subtitle="Vos chantiers apparaissent dans votre agenda et s’y mettent à jour seuls (rafraîchissement par Google : quelques heures)"><div className="p-4">
    <div className="space-y-3 p-3"><h2 className="flex items-center gap-2 font-semibold"><CalendarDays className="h-5 w-5" />Google Agenda · Apple · Outlook</h2>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground"><li>Copiez votre lien privé.</li><li>Google Agenda : « Autres agendas » + puis « À partir de l’URL », collez le lien.</li><li>Apple/Outlook : « Ajouter un agenda par abonnement ».</li></ol>
      {url && <input readOnly aria-label="Lien d’abonnement" className="w-full rounded border bg-muted px-2 py-1 text-xs" value={url} onFocus={e => e.currentTarget.select()} />}
      <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={copy}>Copier mon lien d’agenda</Button>{url && <Button disabled={busy} variant="outline" onClick={() => load(true)}>Régénérer le lien</Button>}</div>
      <p className="text-xs text-warning">Ce lien est privé : toute personne qui l’a voit vos chantiers. Régénérez-le s’il a fuité.</p></div>
  </div>{msg && <p role="status" className="px-4 pb-3 text-sm">{msg}</p>}</Panel></div>;
}
