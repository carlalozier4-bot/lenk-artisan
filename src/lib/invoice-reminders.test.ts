import { describe, expect, it } from 'vitest';
import { levelDue, daysLate, buildReminderMessage, REMINDER_LEVELS, currentLevel, reminderTemplate } from './invoice-reminders';

describe('escalade des relances de factures', () => {
  const none = new Set<string>();
  it('rien avant J-3', () => expect(levelDue('2026-12-10', '2026-12-01', none)).toBeNull());
  it('rappel à J-3', () => expect(levelDue('2026-12-10', '2026-12-07', none)?.key).toBe('-3'));
  it('échéance puis relance', () => { expect(levelDue('2026-12-10', '2026-12-10', none)?.key).toBe('0'); expect(levelDue('2026-12-10', '2026-12-17', none)?.key).toBe('7'); });
  it('ne renvoie pas un palier déjà traité', () => expect(levelDue('2026-12-10', '2026-12-17', new Set(['7']))).toBeNull());
  it('ne rattrape pas les paliers manqués', () => expect(levelDue('2026-12-10', '2026-12-30', new Set(['7']))?.key).toBe('15'));
  it('J+30 = mise en demeure non automatique', () => { const l = levelDue('2026-12-10', '2027-01-09', none)!; expect(l.key).toBe('30'); expect(l.auto).toBe(false); expect(l.alertOwner).toBe(true); });
  it('jours de retard', () => expect(daysLate('2026-12-10', '2026-12-25')).toBe(15));
  it('date invalide', () => expect(levelDue('', '2026-12-25', none)).toBeNull());
  it('J+15 ajoute pénalités pour un professionnel seulement', () => {
    const base = { level: REMINDER_LEVELS[3], values: { client: 'X', facture: 'F1', chantier: 'C', echeance: '2026-12-10', montant: '1 000 €', entreprise: 'E', contact: 'c' }, balance: 1000, due: '2026-12-10', today: '2026-12-25', rate: 12 };
    expect(buildReminderMessage({ ...base, clientType: 'professionnel' })).toContain('Indemnité forfaitaire');
    expect(buildReminderMessage({ ...base, clientType: 'particulier' })).not.toContain('Indemnité forfaitaire');
  });
  it('J+45 = dernier avertissement avant commissaire de justice, non automatique', () => { const l = levelDue('2026-12-10', '2027-01-24', none)!; expect(l.key).toBe('45'); expect(l.auto).toBe(false); expect(l.alertOwner).toBe(true); });
  it('J+60 = dossier à transmettre, non automatique', () => { const l = levelDue('2026-12-10', '2027-02-08', none)!; expect(l.key).toBe('60'); expect(l.auto).toBe(false); });
  it('currentLevel choisit le palier le plus élevé atteint', () => { expect(currentLevel('2026-12-10', '2026-12-01')).toBeNull(); expect(currentLevel('2026-12-10', '2026-12-20')?.key).toBe('7'); expect(currentLevel('2026-12-10', '2027-01-30')?.key).toBe('45'); expect(currentLevel('2026-12-10', '2027-03-01')?.key).toBe('60'); });
  it('le texte J+45 cite le commissaire de justice et reste prudent sur les frais', () => { const t = reminderTemplate(null, '45'); expect(t).toContain('commissaire de justice'); expect(t).toContain('dans les conditions prévues par la loi'); });
});
