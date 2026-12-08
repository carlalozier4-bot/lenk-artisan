import type { BillingLot, BusinessRow } from '@/types/btp';
import { calculateSituationBilling, money } from '@/utils/btpCalculations';

export function whatsappUrl(phone: string) {
  let digits = phone.replace(/[\s().-]/g, '');
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  if (/^0[1-9]\d{8}$/.test(digits)) digits = `+33${digits.slice(1)}`;
  return /^\+[1-9]\d{7,14}$/.test(digits) ? `https://wa.me/${digits.slice(1)}` : null;
}
export function normalizedPhone(phone: string) {
  let digits = phone.replace(/[\s().-]/g, '');
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  if (/^0[1-9]\d{8}$/.test(digits)) digits = `+33${digits.slice(1)}`;
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
}
export function clientMessageLinks(phone: string, text: string) {
  const n = normalizedPhone(phone);
  if (!n) return null;
  return { whatsapp: `https://wa.me/${n.slice(1)}?text=${encodeURIComponent(text)}`, sms: `sms:${n}?&body=${encodeURIComponent(text)}` };
}
export function recordMatches(row: BusinessRow, search: string) {
  const term = search.trim().toLocaleLowerCase('fr');
  return ['name', 'first_name', 'phone', 'email', 'city', 'number', 'code', 'category'].some(key => String(row[key] ?? '').toLocaleLowerCase('fr').includes(term));
}
export function labourTotals(employees: BusinessRow[], timesheets: BusinessRow[], month: string) {
  return employees.map(employee => {
    const entries = timesheets.filter(t => t.company_id === employee.company_id && t['employee_id'] === employee.id && String(t['entry_date'] ?? '').startsWith(month));
    const hours = money(entries.reduce((s, t) => s + Number(t['hours'] ?? 0), 0));
    const days = money(entries.reduce((s, t) => s + Number(t['days'] ?? 0), 0));
    const units = (t: BusinessRow) => (t['cost_pay_mode'] ?? employee['pay_mode']) === 'daily' ? Number(t['days'] ?? 0) : Number(t['hours'] ?? 0);
    const wage = money(entries.reduce((s,t) => s + units(t) * Number(t['cost_pay_rate'] ?? employee['pay_rate'] ?? 0), 0));
    const cost = money(entries.reduce((s,t) => s + units(t) * Number(t['cost_employer_rate'] ?? employee['employer_rate'] ?? 0), 0));
    const pending = money(entries.filter(t => t['payment_status'] !== 'paid').reduce((s, t) => s + units(t) * Number(t['cost_employer_rate'] ?? employee['employer_rate'] ?? 0), 0));
    return { employee, entries, hours, days, wage, cost, pending };
  });
}
export function documentTotals(lines: BillingLot[], retention = 0, prorata = 0, advance = 0) {
  return calculateSituationBilling(lines, retention, prorata, advance);
}
export function stockAfter(current: number, delta: number) {
  if (!Number.isFinite(delta) || delta === 0 || !Number.isFinite(current) || current + delta < 0) throw new Error('Stock insuffisant ou mouvement invalide');
  return money(current + delta);
}