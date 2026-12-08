import type { BillingLot, BusinessRow } from '@/types/btp';
import { money } from '@/utils/btpCalculations';
export const quoteStatuses = ['Brouillon', 'Envoyé', 'Signé', 'Refusé'] as const;
export const projectStatuses = ['Étude', 'Planifié', 'En cours', 'Suspendu', 'Réceptionné', 'Clôturé'] as const;
export const RECOVERY_FEE = 40;
export function latePenalties(balance: number, dueDate: string, today: string, annualRate: number, clientType: string) {
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!valid(dueDate) || !valid(today) || !Number.isFinite(balance) || balance <= 0 || !Number.isFinite(annualRate) || annualRate < 0 || annualRate > 100 || clientType !== 'professionnel') return { days: 0, penalties: 0, fee: 0 };
  const days = Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86400000));
  return { days, penalties: money(balance * annualRate / 100 * days / 365), fee: days > 0 ? RECOVERY_FEE : 0 };
}
export function clientOutstanding(companyId: string, clientId: string, invoices: BusinessRow[], receipts: Receipt[]) {
  return money(invoices.filter(i => i.company_id === companyId && i['client_id'] === clientId).reduce((sum, invoice) => sum + remainingDue(invoice, receipts, invoices), 0));
}
export const reminderOffsets = [-3, 0, 7, 15, 30, 45, 60] as const;
export type Receipt = { invoice_id: string; company_id: string; amount_ttc: number; amount_ht: number; received_on: string };
export const defaultReminderTemplates: Record<string, string> = {
  '-3': 'Bonjour {client},\n\nLa facture {facture} concernant {chantier} arrive à échéance le {echeance}. Le solde restant dû est de {montant}.\nMerci de prévoir son règlement.\n\n{entreprise}\n{contact}',
  '0': 'Bonjour {client},\n\nLa facture {facture} concernant {chantier} est exigible ce jour, le {echeance}. Le montant restant dû est de {montant}. Merci de nous confirmer le règlement.\n\n{entreprise}\n{contact}',
  '7': 'Bonjour {client},\n\nSauf erreur, la facture {facture} concernant {chantier}, échue le {echeance}, présente un solde impayé de {montant}. Merci de nous indiquer la date de règlement prévue.\n\n{entreprise}\n{contact}',
  '15': 'Bonjour {client},\n\nNous vous relançons concernant la facture {facture} pour {chantier}, échue le {echeance}. Le solde de {montant} reste à régler. Merci de régulariser la situation ou de nous contacter.\n\n{entreprise}\n{contact}',
  '30': 'Bonjour {client},\n\nMALGRÉ NOS RELANCES, la facture {facture} concernant {chantier}, échue le {echeance}, reste impayée pour {montant}.\n\nPar la présente, nous vous mettons en demeure de régler cette somme dans un délai de 8 jours à compter de la réception de ce courrier. À défaut, nous engagerons les démarches de recouvrement prévues par la loi.\n\n{entreprise}\n{contact}',
  '45': 'Bonjour {client},\n\nNotre mise en demeure relative à la facture {facture} concernant {chantier}, échue le {echeance}, est restée sans effet. Le solde impayé est de {montant}.\n\nCeci est notre DERNIER AVERTISSEMENT AMIABLE. Si le règlement intégral ne nous parvient pas dans un délai de 8 jours à compter de la réception de ce courrier, nous confierons le recouvrement de cette créance à un commissaire de justice (huissier) et nous nous réservons le droit d’engager toute procédure judiciaire (notamment une injonction de payer). Les frais de recouvrement pourront être mis à votre charge dans les conditions prévues par la loi, en plus des pénalités de retard et, pour un client professionnel, de l’indemnité forfaitaire de recouvrement.\n\n{entreprise}\n{contact}',
  '60': 'Dossier de recouvrement à transmettre\n\nDébiteur : {client}\nFacture : {facture} ({chantier})\nÉchéance : {echeance}\nMontant restant dû : {montant}\n\nPièces à joindre : facture, devis ou contrat signé, relances envoyées (dates), mise en demeure et dernier avertissement avec accusés de réception, échanges avec le client.\n\n{entreprise}\n{contact}',
};
export function renderReminder(template: string, values: Record<string, string>) {
  return template.replace(/\{(client|facture|chantier|echeance|montant|entreprise|contact)\}/g, (token, key: string) => values[key] ?? token);
}
export function remainingDue(invoice: BusinessRow, receipts: Receipt[], allInvoices: BusinessRow[] = []) {
  if (invoice['kind'] === 'Avoir') return 0;
  const credited = allInvoices.filter(c => c.company_id === invoice.company_id && c['credit_for_invoice_id'] === invoice.id).reduce((s, c) => s + Math.abs(Number(c['payable_ttc'] ?? 0)), 0);
  if (['Payée', 'Payé', 'Annulée', 'Annulé', 'Brouillon'].includes(invoice.status ?? '') || !invoice['issue_date']) return 0;
  return Math.max(0, money(Number(invoice['payable_ttc'] ?? 0) - credited - receipts.filter(r => r.company_id === invoice.company_id && r.invoice_id === invoice.id).reduce((s,r) => s + Number(r.amount_ttc), 0)));
}
export function reminderStage(dueDate: string, today: string) {
  const valid = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0,10) === date;
  if (!valid(dueDate) || !valid(today)) return null;
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86400000);
  return reminderOffsets.find(offset => offset === days) ?? null;
}
export function estimateCost(line: BillingLot) {
  return money(line.quantity * ((line.materialCost ?? 0) + (line.labourHours ?? 0) * (line.labourRate ?? 0)));
}
export function fiscalMonth(companyId: string, month: string, receipts: Receipt[], invoices: BusinessRow[], expenses: BusinessRow[], rate: number) {
  const collectedHT = money(receipts.filter(r => r.company_id === companyId && r.received_on.startsWith(`${month}-`)).reduce((s,r) => s + Number(r.amount_ht),0));
  const billedHT = money(invoices.filter(r => r.company_id === companyId && String(r['issue_date'] ?? '').startsWith(`${month}-`) && !['Annulée','Annulé'].includes(r.status ?? '')).reduce((s,r) => s + Number(r.total_ht ?? 0),0));
  const costs = money(expenses.filter(r => r.company_id === companyId && String(r['spent_on'] ?? '').startsWith(`${month}-`)).reduce((s,r) => s + Number(r.amount_ht ?? 0),0));
  const contributions = money(collectedHT * rate / 100);
  return { collectedHT, billedHT, costs, contributions, net: money(collectedHT - costs - contributions) };
}
/** Libellé affiché d'une facture : « Émise » devient « À payer », et « En retard » dès que l'échéance est dépassée. */
export function invoiceStatusLabel(r: { status?: string | null; due_date?: unknown; kind?: unknown }, today = new Date()) {
  const st = String(r.status ?? '');
  if (st === 'Émise' || st === 'Partiellement payée') {
    const due = r.due_date ? new Date(String(r.due_date)).getTime() : NaN;
    if (Number.isFinite(due) && due < new Date(today.toDateString()).getTime()) return 'En retard';
    return st === 'Émise' ? 'À payer' : 'Partiellement payée';
  }
  return st;
}

type PayInvoice = { quote_id?: unknown; kind?: unknown; status?: string | null; total_ht?: unknown; due_date?: unknown };
/** Suivi de paiement d'un devis signé : À facturer, Acompte à émettre / à payer / versé, Payé partiellement ou totalement. */
export function quotePaymentLabel(quote: { id: string; total_ht?: unknown }, invoices: PayInvoice[], today = new Date()) {
  const own = invoices.filter(i => i.quote_id === quote.id && i.kind !== 'Avoir' && i.status !== 'Annulée');
  if (own.length === 0) return 'À facturer';
  const total = Number(quote.total_ht ?? 0), paid = own.filter(i => i.status === 'Payée').reduce((s, i) => s + Number(i.total_ht ?? 0), 0);
  if (total > 0 && paid >= total - 0.01) return 'Payé';
  const deposit = own.find(i => i.kind === 'Acompte');
  const label = (i: PayInvoice) => invoiceStatusLabel(i, today);
  if (paid > 0) return deposit?.status === 'Payée' && own.length === 1 ? 'Acompte versé' : 'Payé partiellement';
  if (deposit && own.length === 1) return deposit.status === 'Brouillon' ? 'Acompte à émettre' : `Acompte ${label(deposit).toLowerCase()}`;
  return own.some(i => label(i) === 'En retard') ? 'En retard' : 'À payer';
}
