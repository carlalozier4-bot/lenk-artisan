import { defaultReminderTemplates, latePenalties, renderReminder } from './follow-up';

/**
 * Procédure complète de relance (jours par rapport à l'échéance).
 * J-3 à J+15 : emails automatiques. J+30, J+45 et J+60 : jamais envoyés sans le dirigeant (courrier recommandé conseillé) ;
 * LENK OS prévient le dirigeant et prépare le texte.
 */
export const REMINDER_LEVELS = [
  { key: '-3', offset: -3, label: 'Rappel avant échéance', alertOwner: false, auto: true, ownerHint: '' },
  { key: '0', offset: 0, label: 'Échéance du jour', alertOwner: false, auto: true, ownerHint: '' },
  { key: '7', offset: 7, label: 'Relance (J+7)', alertOwner: false, auto: true, ownerHint: '' },
  { key: '15', offset: 15, label: 'Relance ferme (J+15)', alertOwner: true, auto: true, ownerHint: '' },
  { key: '30', offset: 30, label: 'Mise en demeure à préparer (J+30)', alertOwner: true, auto: false, ownerHint: ' Préparez la mise en demeure (courrier recommandé avec accusé de réception) depuis « Impayés & relances ».' },
  { key: '45', offset: 45, label: 'Dernier avertissement avant commissaire de justice (J+45)', alertOwner: true, auto: false, ownerHint: ' Préparez le dernier avertissement avant le recours à un commissaire de justice (huissier), en recommandé, depuis « Impayés & relances ».' },
  { key: '60', offset: 60, label: 'Dossier à transmettre au commissaire de justice (J+60)', alertOwner: true, auto: false, ownerHint: ' Le client n’a pas régularisé après l’avertissement : rassemblez le dossier (facture, devis signé, relances, accusés de réception) pour le confier à un commissaire de justice ou engager une injonction de payer.' },
] as const;
export type ReminderLevel = (typeof REMINDER_LEVELS)[number];

const parse = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const daysLate = (due: string, today: string) => Math.round((parse(today) - parse(due)) / 86400000);

/** Palier à déclencher aujourd'hui : le plus élevé atteint, s'il n'a pas déjà été traité. Les paliers manqués ne sont pas rattrapés. */
export function levelDue(due: string, today: string, done: ReadonlySet<string>): ReminderLevel | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
  const d = daysLate(due, today);
  const reached = REMINDER_LEVELS.filter(l => l.offset <= d);
  const top = reached[reached.length - 1];
  return top && !done.has(top.key) ? top : null;
}

export const FORMAL_NOTICE_TEMPLATE = defaultReminderTemplates['30'] ?? '';

/** J+45 : dernier avertissement avant le recours à un commissaire de justice (huissier). À envoyer en recommandé avec accusé de réception. */
export const LAST_WARNING_TEMPLATE = defaultReminderTemplates['45'] ?? '';

/** J+60 : note interne de transmission du dossier à un commissaire de justice. */
export const HANDOVER_TEMPLATE = defaultReminderTemplates['60'] ?? '';

export function reminderTemplate(stored: unknown, key: string) {
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) { const v = (stored as Record<string, unknown>)[key]; if (typeof v === 'string' && v.trim()) return v; }
  return defaultReminderTemplates[key] ?? '';
}

export function buildReminderMessage(opts: { level: ReminderLevel; stored?: unknown; values: Record<string, string>; balance: number; due: string; today: string; rate: number; clientType: string }) {
  const body = renderReminder(reminderTemplate(opts.stored, opts.level.key), opts.values);
  const late = latePenalties(opts.balance, opts.due, opts.today, opts.rate, opts.clientType);
  const extra = opts.level.offset >= 15 && opts.level.offset < 60 && late.days > 0 && late.fee > 0
    ? `\n\nRetard : ${late.days} jours. Pénalités estimées au taux contractuel de ${opts.rate} % : ${late.penalties.toFixed(2).replace('.', ',')} €. Indemnité forfaitaire de recouvrement : ${late.fee.toFixed(2).replace('.', ',')} €.` : '';
  return body + extra;
}

/** Palier le plus élevé atteint à cette date (pour préparer le bon message à la main), ou null avant J-3. */
export function currentLevel(due: string, today: string): ReminderLevel | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return null;
  const d = daysLate(due, today);
  const reached = REMINDER_LEVELS.filter(l => l.offset <= d);
  return reached[reached.length - 1] ?? null;
}
