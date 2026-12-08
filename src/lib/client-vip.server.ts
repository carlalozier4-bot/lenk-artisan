import type { SupabaseClient } from '@supabase/supabase-js';
import { applyVipLock, type VipState } from './client-portal';

/** Applique l'option VIP payante de chaque chantier avant d'envoyer les données au client. */
export async function withVipLock<T extends { project: { id: string; progress: number; status: string }; photos: unknown[] }>(db: SupabaseClient, items: T[]) {
  const ids = [...new Set(items.map((i) => i.project.id))];
  const rows = ids.length ? await db.from('projects').select('id,vip_required,vip_payment_url,vip_paid_at').in('id', ids) : { data: [], error: null };
  if (rows.error) throw new Error('Espace indisponible');
  const by = new Map((rows.data as Array<{ id: string; vip_required: boolean; vip_payment_url: string; vip_paid_at: string | null }>).map((r) => [r.id, { required: r.vip_required, paidAt: r.vip_paid_at, url: r.vip_payment_url } satisfies VipState]));
  return items.map((i) => applyVipLock(i, by.get(i.project.id)));
}
