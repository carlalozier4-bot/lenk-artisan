import { describe, it, expect } from 'vitest';
import { invoiceStatusLabel } from './follow-up';
const today = new Date('2026-11-14T10:00:00');
describe('statut affiché des factures', () => {
  it('Émise → À payer', () => expect(invoiceStatusLabel({ status: 'Émise', due_date: '2026-12-01' }, today)).toBe('À payer'));
  it('échéance dépassée → En retard', () => expect(invoiceStatusLabel({ status: 'Émise', due_date: '2026-11-01' }, today)).toBe('En retard'));
  it('Payée et Brouillon inchangés', () => { expect(invoiceStatusLabel({ status: 'Payée', due_date: '2026-01-01' }, today)).toBe('Payée'); expect(invoiceStatusLabel({ status: 'Brouillon' }, today)).toBe('Brouillon'); });
});

import { quotePaymentLabel } from './follow-up';
describe('suivi de paiement du devis', () => {
  const q = { id: 'q', total_ht: 1000 };
  it('à facturer sans facture', () => expect(quotePaymentLabel(q, [], today)).toBe('À facturer'));
  it('acompte brouillon → à émettre', () => expect(quotePaymentLabel(q, [{ quote_id: 'q', kind: 'Acompte', status: 'Brouillon', total_ht: 300 }], today)).toBe('Acompte à émettre'));
  it('acompte émis → à payer', () => expect(quotePaymentLabel(q, [{ quote_id: 'q', kind: 'Acompte', status: 'Émise', total_ht: 300, due_date: '2026-12-31' }], today)).toBe('Acompte à payer'));
  it('acompte payé → versé', () => expect(quotePaymentLabel(q, [{ quote_id: 'q', kind: 'Acompte', status: 'Payée', total_ht: 300 }], today)).toBe('Acompte versé'));
  it('tout payé → payé', () => expect(quotePaymentLabel(q, [{ quote_id: 'q', kind: 'Acompte', status: 'Payée', total_ht: 300 }, { quote_id: 'q', kind: 'Solde', status: 'Payée', total_ht: 700 }], today)).toBe('Payé'));
});
