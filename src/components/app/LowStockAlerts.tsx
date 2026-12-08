import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { listBusiness } from '@/lib/btp.functions';
import { lowStock } from '@/lib/stock-alerts';

/** Alerte tableau de bord : articles passés sous le seuil réglé par l'utilisateur dans « Achats & stocks ». */
export function LowStockAlerts({ companyId }: { companyId: string }) {
  const list = useServerFn(listBusiness);
  const items = useQuery({ queryKey: ['business', companyId, 'inventory'], queryFn: () => list({ data: { companyId, table: 'inventory' } }), refetchInterval: 30_000, refetchOnWindowFocus: true });
  const low = lowStock(items.data ?? []);
  if (low.length === 0) return null;
  return <section role="alert" className="mb-4 rounded-lg border border-warning/50 bg-warning/10 p-4 text-sm"><p className="font-medium">Stock bas : {low.length} article{low.length > 1 ? 's' : ''} sous votre seuil d’alerte</p><ul className="mt-2 space-y-1">{low.slice(0, 5).map(r => <li key={r.id}>{r.name} · {r.level === 'out' ? <strong>rupture</strong> : <>{r.quantity} restant{Number(r.quantity) > 1 ? 's' : ''} (seuil {r.threshold})</>}</li>)}</ul>{low.length > 5 && <p className="mt-1 text-muted-foreground">… et {low.length - 5} autre{low.length - 5 > 1 ? 's' : ''}</p>}<Link to="/achats" className="mt-2 inline-block underline">Voir le stock</Link></section>;
}
