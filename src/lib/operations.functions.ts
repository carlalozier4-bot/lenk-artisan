import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { projectStatuses } from './follow-up';
import { documentTotals } from './operations';
const scope = { companyId: z.string().uuid(), id: z.string().uuid().optional() };
export const saveManualExpense = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ companyId: z.string().uuid(), name: z.string().min(1), supplier: z.string(), category: z.string(), projectId: z.string().uuid().nullable(), amount: z.number().min(0), vatRate: z.union([z.literal(0), z.literal(5.5), z.literal(10), z.literal(20)]), date: z.string().date(), timesheetId:z.string().uuid().nullable().default(null), inventoryId: z.string().uuid().nullable().default(null), stockQuantity: z.number().positive().nullable().default(null), toProject: z.boolean().default(false), notes: z.string() }).refine(v => (v.inventoryId === null) === (v.stockQuantity === null), 'Indiquez l’article ET la quantité reçue').refine(v => !v.toProject || v.projectId !== null, 'Choisissez un chantier pour livrer sur chantier').parse(input)).handler(async ({ data, context }) => {
  const result = await context.supabase.from('expenses').insert({ company_id: data.companyId, name: data.name, supplier: data.supplier, category: data.category, project_id: data.projectId, amount_ht: data.amount, tva_rate: data.vatRate, spent_on: data.date, timesheet_id:data.timesheetId, notes: data.notes }).select().single();
  if (result.error) throw new Error(result.error.message);
  if (data.inventoryId && data.stockQuantity) {
    // La dépense est la clé du mouvement : un même achat ne peut pas entrer deux fois en stock.
    const move = await context.supabase.rpc('record_stock_movement', { _company: data.companyId, _inventory: data.inventoryId, _project: data.toProject ? data.projectId : null, _quantity: data.stockQuantity, _key: result.data.id, _notes: `Achat : ${data.name}${data.supplier ? ` (${data.supplier})` : ''}` } as never);
    if (move.error) { await context.supabase.from('expenses').delete().eq('company_id', data.companyId).eq('id', result.data.id); throw new Error(`Dépense non enregistrée : ${move.error.message}`); }
  }
  return result.data;
});
export const createCreditNote = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ companyId: z.string().uuid(), id: z.string().uuid(), amountHt: z.number().positive().nullable().default(null), reason: z.string().max(300).default('') }).parse(input)).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('create_credit_note', { _company: data.companyId, _invoice: data.id, _amount_ht: data.amountHt, _reason: data.reason });
  if (result.error) throw new Error(result.error.message); return result.data;
});
export const convertEstimateToQuote = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ companyId: z.string().uuid(), id: z.string().uuid() }).parse(input)).handler(async ({ data, context }) => {
  const est = await context.supabase.from('quotes').select('*').eq('company_id', data.companyId).eq('id', data.id).eq('kind', 'Chiffrage').single();
  if (est.error) throw new Error('Chiffrage introuvable dans cette entreprise');
  if (!est.data.client_id) throw new Error('Rattachez un client au chiffrage avant de le transformer en devis');
  const lines = Array.isArray(est.data.lines) ? est.data.lines : [];
  if (lines.length === 0) throw new Error('Le chiffrage ne contient aucune ligne');
  const result = await context.supabase.from('quotes').insert({ company_id: data.companyId, name: est.data.name.replace(/^Chiffrage\s*[:-]?\s*/i, ''), client_id: est.data.client_id, project_id: est.data.project_id, lines: est.data.lines, total_ht: est.data.total_ht, planned_cost: est.data.planned_cost, notes: est.data.notes, status: 'Brouillon', kind: 'Devis', source_id: est.data.id, version: 1, number: `BROUILLON-${crypto.randomUUID().slice(0, 12).toUpperCase()}` }).select().single();
  if (result.error) throw new Error(result.error.message);
  return result.data;
});
export const saveProject = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ ...scope, name: z.string().min(1), address: z.string(), clientId: z.string().uuid().nullable(), budget: z.number().min(0), progress: z.number().min(0).max(100).default(0), start: z.string().date().nullable(), end: z.string().date().nullable(), status: z.enum(projectStatuses), notes: z.string(), teamId: z.string().uuid().nullable().optional(), employeeId: z.string().uuid().nullable().optional() }).refine(v => !(v.teamId && v.employeeId), 'Un chantier est attribué à une équipe ou à une personne, pas aux deux').refine(v => !v.start || !v.end || v.end >= v.start, 'Fin antérieure au début').parse(input)).handler(async ({ data, context }) => {
  if (data.teamId) { const t = await (context.supabase as unknown as import('@supabase/supabase-js').SupabaseClient).from('teams').select('id').eq('company_id', data.companyId).eq('id', data.teamId).maybeSingle(); if (!t.data) throw new Error('Équipe introuvable'); }
  if (data.employeeId) { const e = await context.supabase.from('employees').select('id').eq('company_id', data.companyId).eq('id', data.employeeId).maybeSingle(); if (!e.data) throw new Error('Salarié introuvable'); }
  const assignment = data.teamId === undefined && data.employeeId === undefined ? {} : { assigned_team_id: data.teamId ?? null, assigned_employee_id: data.employeeId ?? null };
  const values = { company_id: data.companyId, name: data.name, address: data.address, client_id: data.clientId, budget_ht: data.budget, progress: data.progress, start_date: data.start, end_date: data.end, status: data.status, notes: data.notes, ...assignment };
  const result = data.id ? await context.supabase.from('projects').update(values).eq('company_id', data.companyId).eq('id', data.id).select().single() : await context.supabase.from('projects').insert({ ...values, code: `CHT-${crypto.randomUUID().slice(0, 8).toUpperCase()}` }).select().single();
  if (result.error) throw new Error(result.error.message);
  // Date de fin modifiée : l'espace client déjà partagé suit (fin du chantier + 7 jours).
  if (data.id && data.end) { const { portalExpiry } = await import('./client-portal'); await context.supabase.from('client_portal_links').update({ expires_at: portalExpiry(data.end, Date.now()).toISOString() }).eq('company_id', data.companyId).eq('project_id', data.id).is('revoked_at', null); }
  return result.data;
});
const line = z.object({ name: z.string().min(1), unit: z.string().max(12).optional(), steps: z.array(z.string().trim().min(1).max(140)).max(25).optional(), quantity: z.number().min(0), unitPrice: z.number().min(0), progress: z.number().min(0).max(100), previousProgress: z.number().min(0).max(100), previousBilledHT: z.number().min(0).optional(), labourHours: z.number().min(0).optional(), labourRate: z.number().min(0).optional(), materialCost: z.number().min(0).optional(), vatRate: z.union([z.literal(0), z.literal(5.5), z.literal(10), z.literal(20)]) });
export const issueInvoice = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ companyId: z.string().uuid(), id: z.string().uuid() }).parse(input)).handler(async ({ data, context }) => {
  const result = await context.supabase.rpc('issue_invoice', { _company: data.companyId, _invoice: data.id });
  if (result.error) throw new Error(result.error.message); return result.data;
});

export const saveDocumentDraft = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ ...scope, table: z.enum(['quotes', 'invoices']), name: z.string().min(1), clientId: z.string().uuid(), projectId: z.string().uuid().nullable(), lines: z.array(line).min(1), notes: z.string(), dueDate: z.string().date().nullable(), retention: z.number().min(0).max(100), prorata: z.number().min(0).max(100), advance: z.number().min(0), sourceId: z.string().uuid().nullable().default(null), kind: z.enum(['Devis', 'Avenant', 'Chiffrage']).default('Devis'), parentQuoteId: z.string().uuid().nullable().default(null), delayDays: z.number().int().min(-365).max(365).default(0) }).parse(input)).handler(async ({ data, context }) => {
  const effectiveLines = data.table === 'quotes' ? data.lines.map(l => ({ ...l, progress: 100, previousProgress: 0, previousBilledHT: 0 })) : data.lines;
  const totals = documentTotals(effectiveLines, data.table === 'invoices' ? data.retention : 0, data.table === 'invoices' ? data.prorata : 0, data.table === 'invoices' ? data.advance : 0);
  if (totals.payableTTC < 0) throw new Error('Acompte supérieur au montant exigible');
  if (data.table === 'quotes' && data.kind === 'Avenant') {
    if (!data.parentQuoteId) throw new Error('Choisissez le devis de base de cet avenant');
    const parent = await context.supabase.from('quotes').select('id,status,kind,project_id,client_id').eq('company_id', data.companyId).eq('id', data.parentQuoteId).single();
    if (parent.error || parent.data.kind !== 'Devis') throw new Error('Devis de base introuvable dans cette entreprise');
    if (parent.data.status !== 'Signé') throw new Error('Un avenant se rattache à un devis signé');
  }
  let version = 1;
  if (data.sourceId && data.table === 'quotes') {
    const source = await context.supabase.from('quotes').select('id,version').eq('company_id', data.companyId).eq('id', data.sourceId).single();
    if (source.error) throw new Error('Devis source introuvable dans cette entreprise');
    version = source.data.version + 1;
  }
  if (data.id) {
    const existing = await context.supabase.from(data.table).select('status').eq('company_id', data.companyId).eq('id', data.id).single();
    if (existing.error || existing.data.status !== 'Brouillon') throw new Error('Seul un brouillon peut être modifié');
  }
  const common = { company_id: data.companyId, name: data.name, client_id: data.clientId, project_id: data.projectId, lines: effectiveLines, total_ht: totals.monthHT, notes: data.notes, status: 'Brouillon' };
  const values = data.table === 'invoices' ? { ...common, due_date: data.dueDate, vat_amount: totals.totalVAT, total_ttc: totals.grossTTC, payable_ttc: totals.payableTTC, retention_rate: data.retention, prorata_rate: data.prorata, advance_ht: data.advance, tva_rate: data.lines[0]?.vatRate ?? 0 } : { ...common, kind: data.kind, parent_quote_id: data.kind === 'Avenant' ? data.parentQuoteId : null, delay_days: data.kind === 'Avenant' ? data.delayDays : 0, ...(data.id ? {} : { source_id: data.sourceId, version }) };
  const result = data.id ? await context.supabase.from(data.table).update(values).eq('company_id', data.companyId).eq('id', data.id).eq('status', 'Brouillon').select().single() : await context.supabase.from(data.table).insert({ ...values, number: `${data.table === 'quotes' && data.kind === 'Avenant' ? 'AVN' : data.table === 'quotes' && data.kind === 'Chiffrage' ? 'CHF' : 'BROUILLON'}-${crypto.randomUUID().slice(0, 12).toUpperCase()}` }).select().single();
  if (result.error) throw new Error(result.error.message);
  return result.data;
});
export const saveEmployeeContract = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ ...scope, name: z.string().min(1), payMode: z.enum(['hourly', 'daily']), payRate: z.number().min(0), employerRate: z.number().min(0), notes: z.string() }).parse(input)).handler(async ({ data, context }) => {
  const values = { company_id: data.companyId, name: data.name, pay_mode: data.payMode, pay_rate: data.payRate, employer_rate: data.employerRate, notes: data.notes };
  const result = data.id ? await context.supabase.from('employees').update(values).eq('company_id', data.companyId).eq('id', data.id).select().single() : await context.supabase.from('employees').insert(values).select().single();
  if (result.error) throw new Error(result.error.message); return result.data;
});
export const saveTimesheet = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ ...scope, employeeId: z.string().uuid(), projectId: z.string().uuid(), date: z.string().date(), hours: z.number().min(0).max(24), days: z.number().min(0).max(1), notes: z.string(), paymentStatus: z.enum(['pending', 'paid']) }).refine(v => v.hours > 0 || v.days > 0, 'Renseignez les heures ou la journée').parse(input)).handler(async ({ data, context }) => {
  const values = { company_id: data.companyId, employee_id: data.employeeId, project_id: data.projectId, entry_date: data.date, hours: data.hours, days: data.days, notes: data.notes, payment_status: data.paymentStatus, name: `Pointage ${data.date}` };
  const result = data.id ? await context.supabase.from('timesheets').update(values).eq('company_id', data.companyId).eq('id', data.id).select().single() : await context.supabase.from('timesheets').insert(values).select().single();
  if (result.error) throw new Error(result.error.message); return result.data;
});
export const moveStock = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ companyId: z.string().uuid(), inventoryId: z.string().uuid(), projectId: z.string().uuid().nullable(), quantity: z.number().refine(n => Number.isFinite(n) && n !== 0), key: z.string().uuid(), notes: z.string() }).parse(input)).handler(async ({ data, context }) => {
  const params = { _company: data.companyId, _inventory: data.inventoryId, _quantity: data.quantity, _key: data.key, _notes: data.notes };
  const result = data.projectId ? await context.supabase.rpc('record_stock_movement', { ...params, _project: data.projectId }) : await context.supabase.rpc('record_depot_stock_movement', params);
  if (result.error) throw new Error(result.error.message); return result.data;
});/** Seuil d'alerte de stock bas, réglé par l'utilisateur pour chaque article (null = pas d'alerte). Conserve le reste de `details`. */
export const setStockAlert = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ companyId: z.string().uuid(), inventoryId: z.string().uuid(), threshold: z.number().positive().max(1_000_000).nullable() }).parse(input)).handler(async ({ data, context }) => {
  const cur = await context.supabase.from('inventory').select('details').eq('company_id', data.companyId).eq('id', data.inventoryId).single();
  if (cur.error) throw new Error('Article introuvable dans cette entreprise');
  const details = { ...((cur.data.details && typeof cur.data.details === 'object' && !Array.isArray(cur.data.details)) ? cur.data.details as Record<string, unknown> : {}) };
  if (data.threshold === null) delete details['alertThreshold']; else details['alertThreshold'] = data.threshold;
  const upd = await context.supabase.from('inventory').update({ details: details as never }).eq('company_id', data.companyId).eq('id', data.inventoryId).select('id').single();
  if (upd.error) throw new Error(upd.error.message);
  return { ok: true as const };
});
const stockText = (max: number) => z.string().trim().max(max).default('');
/** Fiche article de stock complète (création ou modification). La quantité n'est jamais modifiée ici : elle ne bouge que par mouvements. */
export const saveStockItem = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({
  companyId: z.string().uuid(), id: z.string().uuid().optional(), name: z.string().trim().min(1).max(200), category: z.string().trim().min(1).max(80), notes: stockText(2000),
  reference: stockText(80), brand: stockText(80), supplier: stockText(120), unit: stockText(20), location: stockText(120), barcode: stockText(60),
  unitPriceHt: z.number().min(0).max(10_000_000).nullable().default(null), alertThreshold: z.number().positive().max(1_000_000).nullable().default(null),
}).parse(input)).handler(async ({ data, context }) => {
  let details: Record<string, unknown> = {};
  if (data.id) {
    const cur = await context.supabase.from('inventory').select('details').eq('company_id', data.companyId).eq('id', data.id).single();
    if (cur.error) throw new Error('Article introuvable dans cette entreprise');
    if (cur.data.details && typeof cur.data.details === 'object' && !Array.isArray(cur.data.details)) details = { ...(cur.data.details as Record<string, unknown>) };
  }
  const set = (k: string, v: string | number | null) => { if (v === '' || v === null) delete details[k]; else details[k] = v; };
  set('reference', data.reference); set('brand', data.brand); set('lastSupplier', data.supplier); set('unit', data.unit); set('location', data.location); set('barcode', data.barcode);
  set('lastUnitPriceHt', data.unitPriceHt); set('alertThreshold', data.alertThreshold);
  const values = { company_id: data.companyId, name: data.name, category: data.category, notes: data.notes, details: details as never };
  const res = data.id ? await context.supabase.from('inventory').update(values).eq('company_id', data.companyId).eq('id', data.id).select().single() : await context.supabase.from('inventory').insert({ ...values, quantity: 0 }).select().single();
  if (res.error) throw new Error(res.error.message);
  return res.data;
});

type Db = import('@supabase/supabase-js').SupabaseClient;
/** Affectations des salariés aux chantiers (plusieurs salariés par chantier). */
export const listAssignments = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ companyId: z.string().uuid() }).parse(input)).handler(async ({ data, context }) => {
  const r = await (context.supabase as unknown as Db).from('project_assignments').select('project_id,employee_id,start_date,end_date').eq('company_id', data.companyId).limit(5000);
  if (r.error) throw new Error('Affectations indisponibles : ' + r.error.message);
  return (r.data ?? []) as { project_id: string; employee_id: string; start_date: string | null; end_date: string | null }[];
});
/** Remplace la liste des salariés d'un chantier. Les salariés conservés gardent leurs dates propres. */
export const setProjectAssignments = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((input: unknown) => z.object({ companyId: z.string().uuid(), projectId: z.string().uuid(), employeeIds: z.array(z.string().uuid()).max(100) }).parse(input)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as Db, ids = [...new Set(data.employeeIds)];
  const proj = await db.from('projects').select('id').eq('company_id', data.companyId).eq('id', data.projectId).maybeSingle();
  if (!proj.data) throw new Error('Chantier introuvable');
  if (ids.length) { const emp = await db.from('employees').select('id').eq('company_id', data.companyId).in('id', ids); if ((emp.data ?? []).length !== ids.length) throw new Error('Salarié introuvable dans cette entreprise'); }
  const cur = await db.from('project_assignments').select('employee_id').eq('company_id', data.companyId).eq('project_id', data.projectId);
  if (cur.error) throw new Error(cur.error.message);
  const have = new Set(((cur.data ?? []) as { employee_id: string }[]).map(r => r.employee_id));
  const drop = [...have].filter(id => !ids.includes(id)), add = ids.filter(id => !have.has(id));
  if (drop.length) { const d = await db.from('project_assignments').delete().eq('company_id', data.companyId).eq('project_id', data.projectId).in('employee_id', drop); if (d.error) throw new Error(d.error.message); }
  if (add.length) { const i = await db.from('project_assignments').insert(add.map(employee_id => ({ company_id: data.companyId, project_id: data.projectId, employee_id }))); if (i.error) throw new Error(i.error.message); }
  return { count: ids.length };
});
