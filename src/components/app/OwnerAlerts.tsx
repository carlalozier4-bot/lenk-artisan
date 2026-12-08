import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { listOwnerAlerts, resolveOwnerAlert } from '@/lib/follow-up.functions';
import { Button } from '@/components/ui/button';

/** Alertes du dirigeant : factures en retard, devis sans réponse, relances à faire à la main. */
export function OwnerAlerts({ companyId }: { companyId: string }) {
  const list = useServerFn(listOwnerAlerts), resolve = useServerFn(resolveOwnerAlert), qc = useQueryClient();
  const alerts = useQuery({ queryKey: ['owner-alerts', companyId], queryFn: () => list({ data: { companyId } }), refetchInterval: 30_000, refetchOnWindowFocus: true });
  if (alerts.isPending || alerts.error || !alerts.data?.length) return null;
  return <section aria-label="Alertes" className="mb-4 rounded-lg border border-warning/60 bg-warning/10 p-4">
    <h2 className="mb-2 text-sm font-semibold">À traiter ({alerts.data.length})</h2>
    <ul className="space-y-2">{alerts.data.map(a => <li key={a.id} className="flex items-start justify-between gap-3 text-sm">
      <span><strong>{a.title}</strong><br /><span className="text-muted-foreground">{a.message}</span></span>
      <Button size="sm" variant="outline" onClick={async () => { await resolve({ data: { companyId, id: a.id } }); await qc.invalidateQueries({ queryKey: ['owner-alerts', companyId] }); }}>C’est fait</Button>
    </li>)}</ul>
  </section>;
}
