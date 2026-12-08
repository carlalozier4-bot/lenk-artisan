import { describe, expect, it } from 'vitest';
import { clientMessageLinks } from '@/lib/operations';
describe('liens client', () => {
  it('construit WhatsApp et SMS depuis un numéro français', () => {
    const l = clientMessageLinks('06 12 34 56 78', 'Bonjour à tous');
    expect(l?.whatsapp).toBe('https://wa.me/33612345678?text=Bonjour%20%C3%A0%20tous');
    expect(l?.sms).toContain('sms:+33612345678');
  });
  it('refuse un numéro invalide', () => expect(clientMessageLinks('abc', 'x')).toBeNull());
});
