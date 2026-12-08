import { describe, it, expect } from 'vitest';
import { searchClients, norm } from './client-search';
const clients = [
  { id: 'a', name: 'Martin', first_name: 'Sophie', phone: '06 12 34 56 78', city: 'Lyon', client_type: 'particulier', vip: false },
  { id: 'b', name: 'Bernard Promotion', first_name: 'Paul', phone: '0623456789', city: 'Villeurbanne', client_type: 'professionnel', vip: true },
  { id: 'c', name: 'Élodie Durand', first_name: '', phone: '', city: 'Bron', client_type: 'particulier' },
];
const data = { projects: [{ id: 'p', name: 'Extension maison', code: 'CH-T002', client_id: 'b', address: '8 avenue Foch' }], quotes: [{ id: 'q', number: 'DEV-2026-000005', name: 'Salle de bain', kind: 'Devis', client_id: 'a' }], invoices: [] };
const ids = (t: string, f = {}, u = new Set<string>()) => searchClients(clients as never, data as never, t, f, u).map(r => r.client.id);
describe('moteur de recherche clients', () => {
  it('sans accent ni casse', () => { expect(norm('Élodie')).toBe('elodie'); expect(ids('elodie')).toEqual(['c']); });
  it('prénom + nom dans n’importe quel ordre', () => { expect(ids('sophie martin')).toEqual(['a']); expect(ids('martin sophie')).toEqual(['a']); });
  it('téléphone avec ou sans espaces', () => { expect(ids('0612')).toEqual(['a']); expect(ids('06 23 45')).toEqual(['b']); });
  it('retrouve via un chantier ou un devis', () => { const r = searchClients(clients as never, data as never, 'extension'); expect(r.map(x => x.client.id)).toEqual(['b']); expect(r[0]?.reasons[0]).toContain('Chantier'); expect(ids('dev-2026-000005')).toEqual(['a']); });
  it('tous les mots doivent correspondre', () => expect(ids('martin lyon bron')).toEqual([]));
  it('filtres type, VIP, impayés', () => { expect(ids('', { type: 'professionnel' })).toEqual(['b']); expect(ids('', { vip: true })).toEqual(['b']); expect(ids('', { unpaid: true }, new Set(['c']))).toEqual(['c']); });
});

import { searchRecords } from './client-search';
describe('recherche dans les listes', () => {
  const rows = [{ id: '1', name: 'Salle de bain', number: 'DEV-2026-000005', status: 'Signé' }, { id: '2', name: 'Extension', number: 'DEV-2026-000006', status: 'Envoyé' }];
  const client = (r: { id: string }) => [r.id === '1' ? 'Martin' : 'Bernard'];
  it('par client, numéro, libellé', () => { expect(searchRecords(rows as never, 'martin', client as never).map(r => r.id)).toEqual(['1']); expect(searchRecords(rows as never, '000006', client as never).map(r => r.id)).toEqual(['2']); expect(searchRecords(rows as never, 'SALLE bain', client as never).map(r => r.id)).toEqual(['1']); });
  it('filtre par statut', () => expect(searchRecords(rows as never, '', client as never, 'Envoyé').map(r => r.id)).toEqual(['2']));
});
