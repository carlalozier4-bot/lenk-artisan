import { describe, it, expect } from 'vitest';
import { reminderDue, newCode, newSignToken, signTokenSchema, hashCode, quoteDigest, sha256Hex } from './quote-sign';

const day = 86400000, now = new Date('2026-11-14T08:00:00Z');
describe('relance à 30 jours', () => {
  it('relance un devis envoyé depuis 30 jours', () => expect(reminderDue({ status: 'Envoyé', sent_at: new Date(now.getTime() - 30 * day).toISOString() }, now)).toBe(true));
  it('pas avant 30 jours', () => expect(reminderDue({ status: 'Envoyé', sent_at: new Date(now.getTime() - 29 * day).toISOString() }, now)).toBe(false));
  it('repart de la dernière relance', () => expect(reminderDue({ status: 'Envoyé', sent_at: new Date(now.getTime() - 70 * day).toISOString(), reminder_sent_at: new Date(now.getTime() - 10 * day).toISOString(), reminder_count: 1 }, now)).toBe(false));
  it('jamais pour un devis signé ou brouillon', () => { expect(reminderDue({ status: 'Signé', sent_at: '2026-01-01' }, now)).toBe(false); expect(reminderDue({ status: 'Brouillon', sent_at: null }, now)).toBe(false); });
  it('maximum 3 relances', () => expect(reminderDue({ status: 'Envoyé', sent_at: '2026-01-01', reminder_count: 3 }, now)).toBe(false));
});
describe('jetons et preuve', () => {
  it('jeton valide, code à 6 chiffres', () => { expect(signTokenSchema.safeParse(newSignToken()).success).toBe(true); expect(newCode()).toMatch(/^\d{6}$/); });
  it('le code est lié au devis', async () => expect(await hashCode('a', '123456')).not.toBe(await hashCode('b', '123456')));
  it('l’empreinte change si le devis change', async () => {
    const q = { id: '1', number: 'DEV-1', kind: 'Devis', name: 'x', lines: [{ a: 1 }], total_ht: 100, version: 1, client_id: 'c', company_id: 'e' };
    expect(await quoteDigest(q)).toBe(await quoteDigest({ ...q })); expect(await quoteDigest(q)).not.toBe(await quoteDigest({ ...q, total_ht: 101 })); expect(await sha256Hex('a')).toHaveLength(64);
  });
});
