import type { SupabaseClient } from '@supabase/supabase-js';
type Row = Record<string, unknown>;

/** Crée une alerte pour le dirigeant (une seule fois par type/élément/palier). */
export async function raiseAlert(db: SupabaseClient, a: { companyId: string; kind: string; refId: string; level?: string; title: string; message: string }) {
  await db.from('owner_alerts').upsert({ company_id: a.companyId, kind: a.kind, ref_id: a.refId, level: a.level ?? '', title: a.title, message: a.message }, { onConflict: 'kind,ref_id,level', ignoreDuplicates: true });
}

/** Envoie au dirigeant un seul email par entreprise avec toutes les nouvelles alertes. */
export async function sendAlertDigests(db: SupabaseClient, origin: string) {
  const { sendEmail } = await import('./email.server');
  const pending = await db.from('owner_alerts').select('*').is('emailed_at', null).is('resolved_at', null).limit(500);
  const byCompany = new Map<string, Row[]>();
  for (const r of (pending.data ?? []) as Row[]) { const k = String(r['company_id']); byCompany.set(k, [...(byCompany.get(k) ?? []), r]); }
  let sent = 0;
  for (const [companyId, alerts] of byCompany) {
    const co = (await db.from('companies').select('name,email').eq('id', companyId).single()).data as Row | null;
    const to = String(co?.['email'] ?? '').trim();
    if (!to) continue;
    try {
      await sendEmail({ to, subject: `LENK OS · ${alerts.length} alerte${alerts.length > 1 ? 's' : ''} à traiter`, text: `Bonjour,\n\nCes points demandent votre attention :\n\n${alerts.map(a => `• ${String(a['title'])} — ${String(a['message'])}`).join('\n')}\n\nOuvrez votre espace : ${origin}\n\nLENK OS`, fromName: 'LENK OS' });
      await db.from('owner_alerts').update({ emailed_at: new Date().toISOString() }).in('id', alerts.map(a => String(a['id'])));
      sent++;
    } catch { /* email non configuré : l'alerte reste visible dans l'application */ }
  }
  return sent;
}
