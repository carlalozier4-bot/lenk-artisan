import { z } from 'zod';

export const signTokenSchema = z.string().regex(/^[a-f0-9]{64}$/, 'Lien de signature invalide');
export const REMINDER_AFTER_DAYS = 30;
export const MAX_REMINDERS = 3;
export const SIGN_LINK_VALID_DAYS = 45;

export async function sha256Hex(value: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))).map(v => v.toString(16).padStart(2, '0')).join('');
}
export const newSignToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32))).map(v => v.toString(16).padStart(2, '0')).join('');
export function newCode() { const n = crypto.getRandomValues(new Uint32Array(1))[0] ?? 0; return String(n % 1_000_000).padStart(6, '0'); }
export const hashCode = (quoteId: string, code: string) => sha256Hex(`${quoteId}:${code}`);

/** Empreinte SHA-256 du contenu contractuel du devis au moment de la signature. */
export async function quoteDigest(q: { id: string; number: unknown; kind: unknown; name: unknown; lines: unknown; total_ht: unknown; version: unknown; client_id: unknown; company_id: unknown }) {
  return sha256Hex(JSON.stringify({ id: q.id, company: q.company_id, client: q.client_id, number: q.number, kind: q.kind, version: q.version, name: q.name, lines: q.lines, totalHT: q.total_ht }));
}

export type ReminderRow = { status?: string | null; sent_at?: string | null; reminder_sent_at?: string | null; reminder_count?: number | null };
/** Un devis « Envoyé » dont le dernier envoi ou la dernière relance date de 30 jours ou plus. */
export function reminderDue(q: ReminderRow, now = new Date()) {
  if (q.status !== 'Envoyé' || !q.sent_at) return false;
  if ((q.reminder_count ?? 0) >= MAX_REMINDERS) return false;
  const ref = new Date(String(q.reminder_sent_at ?? q.sent_at)).getTime();
  return Number.isFinite(ref) && now.getTime() - ref >= REMINDER_AFTER_DAYS * 86400000;
}
export const channelLabel = (c: string | null | undefined) => c === 'email' ? 'Email' : c === 'whatsapp' ? 'WhatsApp' : c === 'sms' ? 'SMS' : '—';
