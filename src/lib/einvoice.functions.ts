import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { EINVOICE_CONSENT_VERSION, consentHash } from './einvoice-consent';
import { ENTERPRISE_SIZES, OPERATION_TYPES, accountPayload, companyBlockers, contactPayload, dgfipPayload, parisDay, siren, invoicePayload, sendBlockers, type EInvoiceClient, type EInvoiceCompany, type EInvoiceRow } from './einvoice';

const scope = z.object({ companyId: z.string().uuid() });
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => Number(v ?? 0) || 0;

/** Envois et statuts de facture électronique de l'entreprise. */
export const listEinvoiceSubmissions = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => scope.parse(v)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as import('@supabase/supabase-js').SupabaseClient;
  const r = await db.from('einvoice_submissions').select('invoice_id,state,error,sent_at,checked_at,provider_invoice_id').eq('company_id', data.companyId);
  if (r.error) throw new Error(r.error.message);
  const { b2bConfigured, b2bSandbox } = await import('./b2brouter.server');
  const consent = await db.from('einvoice_consents').select('accepted_at').eq('company_id', data.companyId).eq('version', EINVOICE_CONSENT_VERSION).maybeSingle();
  const dg = await db.from('companies').select('einvoice_dgfip_activated_at,einvoice_sendable_from').eq('id', data.companyId).maybeSingle();
  return { dgfipActivatedAt: (dg.data?.einvoice_dgfip_activated_at as string | null | undefined) ?? null, sendableFrom: (dg.data?.einvoice_sendable_from as string | null | undefined) ?? null, activatedAt: (consent.data?.accepted_at as string | undefined) ?? null, rows: (r.data ?? []) as { invoice_id: string; state: string; error: string | null; sent_at: string | null; checked_at: string | null; provider_invoice_id: string | null }[], configured: b2bConfigured(), sandbox: b2bSandbox() };
});

/** Transmet une facture émise par la plateforme agréée. Crée au besoin le compte de l'entreprise et le contact du client chez B2Brouter. */
export const sendEinvoice = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => scope.extend({ invoiceId: z.string().uuid(), pdfBase64: z.string().max(8_000_000).regex(/^[A-Za-z0-9+/=]*$/).nullable().default(null) }).parse(v)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as import('@supabase/supabase-js').SupabaseClient;
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const svc = supabaseAdmin as unknown as import('@supabase/supabase-js').SupabaseClient;
  const b2b = await import('./b2brouter.server');
  if (!b2b.b2bConfigured()) throw new Error("La facture électronique n'est pas encore configurée.");
  const [inv, co] = await Promise.all([db.from('invoices').select('*').eq('company_id', data.companyId).eq('id', data.invoiceId).single(), db.from('companies').select('*').eq('id', data.companyId).single()]);
  if (inv.error || co.error) throw new Error('Facture ou entreprise introuvable.');
  const clientRes = inv.data.client_id ? await db.from('clients').select('*').eq('company_id', data.companyId).eq('id', inv.data.client_id).maybeSingle() : { data: null };
  const company: EInvoiceCompany = { name: str(co.data.name), siret: str(co.data.siret), tva_number: str(co.data.tva_number) || null, address: str(co.data.address), email: str(co.data.email), tva_regime: str((co.data as Record<string, unknown>)['tva_regime']) || null };
  const c = clientRes.data as Record<string, unknown> | null;
  const client: EInvoiceClient | undefined = c ? { id: str(c['id']), name: str(c['name']), siret: str(c['siret']), address: str(c['address']), city: str(c['city']), email: str(c['email']), client_type: str(c['client_type']) } : undefined;
  const row: EInvoiceRow = { number: str(inv.data.number), name: str(inv.data.name), kind: str(inv.data.kind), status: str(inv.data.status), issue_date: inv.data.issue_date ?? null, due_date: inv.data.due_date ?? null, total_ht: num(inv.data.total_ht), vat_amount: num(inv.data.vat_amount), total_ttc: num(inv.data.total_ttc), tva_rate: num(inv.data.tva_rate), original: null };
  if (inv.data.credit_for_invoice_id) { const o = await db.from('invoices').select('number,issue_date').eq('company_id', data.companyId).eq('id', inv.data.credit_for_invoice_id).maybeSingle(); if (o.data?.number && o.data.issue_date) row.original = { number: str(o.data.number), date: str(o.data.issue_date) }; }
  const consent = await svc.from('einvoice_consents').select('id').eq('company_id', data.companyId).eq('version', EINVOICE_CONSENT_VERSION).maybeSingle();
  if (!consent.data) throw new Error("Activez d'abord la facture électronique (accord du dirigeant).");
  const dgAt = (co.data as Record<string, unknown>)['einvoice_dgfip_activated_at'], from = str((co.data as Record<string, unknown>)['einvoice_sendable_from']);
  if (!dgAt) throw new Error("Terminez l'activation de la facture électronique dans Paramètres (informations d'activité), puis réessayez.");
  if (from && from > parisDay(0)) throw new Error(`Activation en cours : l'inscription à l'annuaire est publiée dans la nuit. Vous pourrez envoyer à partir du ${from.split('-').reverse().join('/')} au matin.`);
  const blockers = sendBlockers(company, client, row);
  if (blockers.length) throw new Error(blockers.join(' '));
  const prev = await svc.from('einvoice_submissions').select('state,provider_invoice_id').eq('company_id', data.companyId).eq('invoice_id', data.invoiceId).maybeSingle();
  if (prev.data && prev.data.state !== 'error') throw new Error('Cette facture a déjà été transmise.');
  try {
    let accountId = str((co.data as Record<string, unknown>)['b2brouter_account_id']);
    if (!accountId) { accountId = await b2b.createAccount(accountPayload(company)); await svc.from('companies').update({ b2brouter_account_id: accountId }).eq('id', data.companyId); }
    const simplified = client!.client_type === 'particulier';
    let contactId = '';
    if (!simplified) {
      const known = await svc.from('einvoice_contacts').select('contact_id').eq('company_id', data.companyId).eq('client_id', client!.id).maybeSingle();
      contactId = (known.data?.contact_id as string | undefined) ?? '';
      if (!contactId) { contactId = await b2b.createContact(accountId, contactPayload(client!, { sandbox: b2b.b2bSandbox() })); await svc.from('einvoice_contacts').insert({ company_id: data.companyId, client_id: client!.id, contact_id: contactId }); }
    }
    const created = await b2b.createInvoice(accountId, invoicePayload(row, contactId, str(inv.data.tax_mention), { ...(simplified ? { simplifiedFor: client!.name } : {}), ...(data.pdfBase64 ? { sendAfterImport: false } : {}) }));
    await svc.from('einvoice_submissions').upsert({ company_id: data.companyId, invoice_id: data.invoiceId, provider_invoice_id: created.id, state: created.state, error: null, sent_at: new Date().toISOString(), checked_at: new Date().toISOString() }, { onConflict: 'company_id,invoice_id' });
    // « send_after_import » ne part pas toujours : si la facture reste « créée », on déclenche l'envoi tout de suite, pour obtenir la vraie raison en cas de refus.
    let state = created.state, warning = '';
    if (created.state === 'new') {
      let noPdf = '';
      if (data.pdfBase64) { try { await b2b.attachPdfView(created.id, new Uint8Array(Buffer.from(data.pdfBase64, 'base64')), `facture-${row.number.replace(/[^\w.-]/g, '_')}.pdf`); } catch (e) { noPdf = (e instanceof Error ? e.message : 'PDF non joint') + ' La facture est partie avec la présentation de la plateforme (peut être en anglais).'; } }
      try { await b2b.sendCreatedInvoice(created.id); state = (await b2b.getInvoice(created.id)).state; }
      catch (e) { warning = (e instanceof Error ? e.message : 'Envoi refusé par la plateforme').slice(0, 600); }
      if (!warning && noPdf) warning = noPdf.slice(0, 600);
      await svc.from('einvoice_submissions').update({ state, error: warning || null, checked_at: new Date().toISOString() }).eq('company_id', data.companyId).eq('invoice_id', data.invoiceId);
    }
    return { state, warning, sandbox: b2b.b2bSandbox() };
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Transmission impossible';
    await svc.from('einvoice_submissions').upsert({ company_id: data.companyId, invoice_id: data.invoiceId, provider_invoice_id: prev.data?.provider_invoice_id ?? null, state: 'error', error: message.slice(0, 600), checked_at: new Date().toISOString() }, { onConflict: 'company_id,invoice_id' });
    throw new Error(message);
  }
});

/** Relit le statut chez B2Brouter (livrée, refusée, payée…). */
export const refreshEinvoice = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => scope.extend({ invoiceId: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as import('@supabase/supabase-js').SupabaseClient;
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const svc = supabaseAdmin as unknown as import('@supabase/supabase-js').SupabaseClient;
  const own = await db.from('einvoice_submissions').select('company_id,invoice_id,provider_invoice_id,state').eq('company_id', data.companyId).eq('invoice_id', data.invoiceId).maybeSingle();
  if (!own.data?.provider_invoice_id) throw new Error("Cette facture n'a pas été transmise.");
  const num = await db.from('invoices').select('number').eq('company_id', data.companyId).eq('id', data.invoiceId).single();
  const { syncSubmission } = await import('./einvoice-sync.server');
  const s = await syncSubmission(svc, own.data as { company_id: string; invoice_id: string; provider_invoice_id: string; state: string }, String(num.data?.number ?? ''));
  return { state: s.state, error: s.error };
});

/** Relance l'envoi d'une facture restée au statut « créée » chez la plateforme (cas : envoi demandé avant l'activation complète du compte). */
export const pushEinvoice = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => scope.extend({ invoiceId: z.string().uuid(), pdfBase64: z.string().max(8_000_000).regex(/^[A-Za-z0-9+/=]*$/).nullable().default(null) }).parse(v)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as import('@supabase/supabase-js').SupabaseClient;
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const svc = supabaseAdmin as unknown as import('@supabase/supabase-js').SupabaseClient;
  const own = await db.from('einvoice_submissions').select('company_id,invoice_id,provider_invoice_id,state').eq('company_id', data.companyId).eq('invoice_id', data.invoiceId).maybeSingle();
  if (!own.data?.provider_invoice_id) throw new Error("Cette facture n'a pas été transmise.");
  if (own.data.state !== 'new') throw new Error("Cette facture n'est plus au statut « créée » : actualisez son statut.");
  const owner = await db.rpc('is_company_owner', { _company: data.companyId });
  if (!owner.data) throw new Error("Seul le dirigeant peut relancer l'envoi.");
  const b2b = await import('./b2brouter.server');
  if (data.pdfBase64) { const n = await db.from('invoices').select('number').eq('company_id', data.companyId).eq('id', data.invoiceId).single(); await b2b.attachPdfView(String(own.data.provider_invoice_id), new Uint8Array(Buffer.from(data.pdfBase64, 'base64')), `facture-${String(n.data?.number ?? 'facture').replace(/[^\w.-]/g, '_')}.pdf`); }
  await b2b.sendCreatedInvoice(String(own.data.provider_invoice_id));
  const num = await db.from('invoices').select('number').eq('company_id', data.companyId).eq('id', data.invoiceId).single();
  const { syncSubmission } = await import('./einvoice-sync.server');
  const s = await syncSubmission(svc, own.data as { company_id: string; invoice_id: string; provider_invoice_id: string; state: string }, String(num.data?.number ?? ''));
  return { state: s.state, error: s.error };
});

/** Activation par le dirigeant : accord daté et enregistré, puis création du compte de l'entreprise chez la plateforme agréée. */
export const activateEinvoice = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => scope.extend({ accepted: z.literal(true), version: z.string(), enterpriseSize: z.enum(ENTERPRISE_SIZES), nafCode: z.string().regex(/^\d{2}$/, 'Code NAF : 2 chiffres (ex. 43).'), typeOperation: z.enum(OPERATION_TYPES), email: z.string().email() }).parse(v)).handler(async ({ data, context }) => {
  if (data.version !== EINVOICE_CONSENT_VERSION) throw new Error("Le texte d'accord a changé : rechargez la page.");
  const db = context.supabase as unknown as import('@supabase/supabase-js').SupabaseClient;
  const owner = await db.rpc('is_company_owner', { _company: data.companyId });
  if (!owner.data) throw new Error('Seul le dirigeant peut activer la facture électronique.');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const svc = supabaseAdmin as unknown as import('@supabase/supabase-js').SupabaseClient;
  const b2b = await import('./b2brouter.server');
  if (!b2b.b2bConfigured()) throw new Error("La facture électronique n'est pas encore configurée.");
  const co = await db.from('companies').select('*').eq('id', data.companyId).single();
  if (co.error) throw new Error('Entreprise introuvable.');
  const company: EInvoiceCompany = { name: str(co.data.name), siret: str(co.data.siret), tva_number: str(co.data.tva_number) || null, address: str(co.data.address), email: str(co.data.email) };
  const problems = companyBlockers(company);
  if (problems.length) throw new Error(problems.join(' '));
  let accountId = str((co.data as Record<string, unknown>)['b2brouter_account_id']);
  if (!accountId) { accountId = await b2b.createAccount(accountPayload(company)); await svc.from('companies').update({ b2brouter_account_id: accountId }).eq('id', data.companyId); }
  const ins = await svc.from('einvoice_consents').upsert({ company_id: data.companyId, user_id: (context as unknown as { userId: string }).userId, version: EINVOICE_CONSENT_VERSION, text_sha256: await consentHash(), siren: siren(company.siret) }, { onConflict: 'company_id,version', ignoreDuplicates: true });
  if (ins.error) throw new Error(ins.error.message);
  // Activation auprès de l'administration : inscription à l'annuaire (publiée dans la nuit) et réception Peppol.
  let sendableFrom = str((co.data as Record<string, unknown>)['einvoice_sendable_from']);
  if (!(co.data as Record<string, unknown>)['einvoice_dgfip_activated_at']) {
    try { await b2b.createDgfipSetting(accountId, dgfipPayload({ enterpriseSize: data.enterpriseSize, nafCode: data.nafCode, typeOperation: data.typeOperation, email: data.email })); }
    catch (e) { throw new Error(`Activation auprès de l'administration refusée : ${e instanceof Error ? e.message : 'erreur inconnue'}`); }
    sendableFrom = parisDay(1);
    const up = await svc.from('companies').update({ einvoice_dgfip_activated_at: new Date().toISOString(), einvoice_sendable_from: sendableFrom, einvoice_enterprise_size: data.enterpriseSize, einvoice_naf_code: data.nafCode, einvoice_type_operation: data.typeOperation }).eq('id', data.companyId);
    if (up.error) throw new Error(up.error.message);
  }
  return { ok: true as const, sandbox: b2b.b2bSandbox(), sendableFrom };
});

/** Factures fournisseurs reçues par voie électronique, à valider. */
export const listReceivedEinvoices = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => scope.parse(v)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as import('@supabase/supabase-js').SupabaseClient;
  const r = await db.from('einvoice_received').select('id,number,supplier,issue_date,due_date,total_ht,vat_amount,total_ttc,lines,needs_review,expense_id,received_at,document_path,document_name,refused_at,refused_reason').eq('company_id', data.companyId).order('received_at', { ascending: false }).limit(200);
  if (r.error) throw new Error(r.error.message);
  return (r.data ?? []) as { id: string; number: string; supplier: string; issue_date: string | null; due_date: string | null; total_ht: number; vat_amount: number; total_ttc: number; lines: { description: string; quantity: number; unit: string; unitPriceHt: number; vatPercent: number }[]; needs_review: string | null; expense_id: string | null; received_at: string; document_path: string | null; document_name: string | null; refused_at: string | null; refused_reason: string | null }[];
});

/** Valide une facture reçue : crée la dépense (une seule fois) et, si demandé, entre le matériel en stock avec le corps de métier choisi pour chaque ligne. */
export const importReceivedEinvoice = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => scope.extend({ id: z.string().uuid(), category: z.string().min(1).max(80), projectId: z.string().uuid().nullable(), stock: z.array(z.object({ index: z.number().int().min(0).max(500), trade: z.string().min(1).max(80) })).max(500).default([]) }).parse(v)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as import('@supabase/supabase-js').SupabaseClient;
  const r = await db.from('einvoice_received').select('*').eq('company_id', data.companyId).eq('id', data.id).single();
  if (r.error) throw new Error('Facture reçue introuvable.');
  if (r.data.expense_id) throw new Error('Cette facture est déjà enregistrée en dépense.');
  if (r.data.refused_at) throw new Error('Cette facture a été refusée.');
  const ht = Number(r.data.total_ht), rate = ht > 0 ? Math.round((Number(r.data.vat_amount) / ht) * 10000) / 100 : 0;
  const day = r.data.issue_date ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  const ex = await db.from('expenses').insert({ company_id: data.companyId, project_id: data.projectId, name: `${r.data.supplier || 'Fournisseur'}${r.data.number ? ` · facture ${r.data.number}` : ''}`, supplier: r.data.supplier, category: data.category, amount_ht: ht, tva_rate: rate, spent_on: day, notes: `Facture électronique reçue par la plateforme agréée (n° ${r.data.number || '—'}). TVA facturée : ${Number(r.data.vat_amount).toFixed(2)} EUR.` }).select('id').single();
  if (ex.error) throw new Error(ex.error.message);
  const undo = async () => { await db.from('expenses').delete().eq('company_id', data.companyId).eq('id', ex.data.id); };
  let stock = { entered: 0, created: 0 };
  if (data.stock.length) {
    const lines = (r.data.lines ?? []) as { description: string; quantity: number; unit: string; unitPriceHt: number }[];
    const { STOCK_TRADES } = await import('./expense-validation');
    const picked = data.stock.filter(s => lines[s.index]).map(s => ({ i: s.index, trade: (STOCK_TRADES as readonly string[]).includes(s.trade) ? s.trade : 'Autre' }));
    try {
      const { intakeStock } = await import('./stock-intake.server');
      const all = lines.map((l, i) => ({ designation: l.description, quantity: picked.some(p => p.i === i) ? Number(l.quantity) : 0, unit: l.unit ?? '', unitPriceHt: Number(l.unitPriceHt) || 0, trade: picked.find(p => p.i === i)?.trade ?? 'Autre' }));
      stock = await intakeStock(db, { companyId: data.companyId, lines: all, supplier: str(r.data.supplier), invoiceNumber: str(r.data.number), day, ref: `einv:${data.id}`, expenseId: ex.data.id, documentPath: r.data.document_path ?? null, fileName: str(r.data.document_name), source: 'manuel' });
    } catch (e) { await undo(); throw new Error(`Stock non enregistré, dépense annulée : ${e instanceof Error ? e.message : 'erreur'}`); }
  }
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const svc = supabaseAdmin as unknown as import('@supabase/supabase-js').SupabaseClient;
  const mark = await svc.from('einvoice_received').update({ expense_id: ex.data.id }).eq('company_id', data.companyId).eq('id', data.id).is('expense_id', null);
  if (mark.error) { await undo(); throw new Error(mark.error.message); }
  return { expenseId: ex.data.id as string, stock };
});

/** Refuse une facture reçue (erreur de prix, commande inconnue…) : le motif part à l'émetteur via la plateforme. */
export const refuseReceivedEinvoice = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => scope.extend({ id: z.string().uuid(), reason: z.string().trim().min(3).max(500) }).parse(v)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as import('@supabase/supabase-js').SupabaseClient;
  const r = await db.from('einvoice_received').select('provider_invoice_id,expense_id,refused_at').eq('company_id', data.companyId).eq('id', data.id).single();
  if (r.error) throw new Error('Facture reçue introuvable.');
  if (r.data.expense_id) throw new Error('Cette facture est déjà enregistrée en dépense : elle ne peut plus être refusée.');
  if (r.data.refused_at) throw new Error('Cette facture est déjà refusée.');
  const { refuseInvoice } = await import('./b2brouter.server');
  if (!String(r.data.provider_invoice_id).startsWith('TEST-')) await refuseInvoice(String(r.data.provider_invoice_id), data.reason);
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const svc = supabaseAdmin as unknown as import('@supabase/supabase-js').SupabaseClient;
  const up = await svc.from('einvoice_received').update({ refused_at: new Date().toISOString(), refused_reason: data.reason }).eq('company_id', data.companyId).eq('id', data.id);
  if (up.error) throw new Error(up.error.message);
  return { ok: true as const };
});

/** Envoie à l'adresse e-mail de l'entreprise (donc au dirigeant) un récapitulatif de la facture, via Resend. Sert aux tests et d'archive. */
export const emailInvoiceCopy = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => scope.extend({ invoiceId: z.string().uuid(), pdfBase64: z.string().max(6_000_000).regex(/^[A-Za-z0-9+/=]*$/).nullable().default(null), fileName: z.string().max(120).regex(/^[\w.-]+$/).default('facture.pdf') }).parse(v)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as import('@supabase/supabase-js').SupabaseClient;
  const [inv, co] = await Promise.all([db.from('invoices').select('*').eq('company_id', data.companyId).eq('id', data.invoiceId).single(), db.from('companies').select('name,email,siret').eq('id', data.companyId).single()]);
  if (inv.error || co.error) throw new Error('Facture ou entreprise introuvable.');
  const to = str(co.data.email); if (!to) throw new Error("Renseignez l'e-mail de l'entreprise dans les paramètres.");
  const cl = inv.data.client_id ? await db.from('clients').select('name').eq('company_id', data.companyId).eq('id', inv.data.client_id).maybeSingle() : { data: null };
  const eur = (n: unknown) => `${Number(n).toFixed(2).replace('.', ',')} €`;
  const lines = ((inv.data.lines ?? []) as { name: string; quantity: number; unit?: string; unitPrice: number }[]).map(l => `• ${l.name} — ${l.quantity} ${l.unit ?? ''} × ${eur(l.unitPrice)} HT`).join('\n');
  const text = `Facture ${str(inv.data.number)} — ${str(co.data.name)}\n\nClient : ${str(cl.data?.name)}\nÉmise le : ${str(inv.data.issue_date)} · échéance : ${str(inv.data.due_date)}\n\n${lines}\n\nTotal HT : ${eur(inv.data.total_ht)}\nTVA : ${eur(inv.data.vat_amount)}\nTotal TTC : ${eur(inv.data.total_ttc)}\n\n${data.pdfBase64 ? 'Le fichier Factur-X (PDF avec XML intégré) est joint à ce message.\n\n' : ''}(Copie de test envoyée depuis LENK OS.)`;
  const { sendEmail } = await import('./email.server');
  await sendEmail({ to, subject: `Facture ${str(inv.data.number)} — ${str(co.data.name)}`, text, fromName: str(co.data.name), ...(data.pdfBase64 ? { attachments: [{ filename: data.fileName, content: data.pdfBase64 }] } : {}) });
  return { sentTo: to.replace(/^(.).*(@.*)$/, '$1•••$2') };
});

/** Fichier tel qu'archivé et transmis par la plateforme agréée (ce que reçoit le client). Indisponible tant que la facture n'est pas réellement partie. */
export const downloadSentEinvoice = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => scope.extend({ invoiceId: z.string().uuid(), kind: z.enum(['legal', 'pdf']).default('legal') }).parse(v)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as import('@supabase/supabase-js').SupabaseClient;
  const own = await db.from('einvoice_submissions').select('provider_invoice_id').eq('company_id', data.companyId).eq('invoice_id', data.invoiceId).maybeSingle();
  if (!own.data?.provider_invoice_id) throw new Error("Cette facture n'a pas été transmise.");
  const { downloadOriginal } = await import('./b2brouter.server');
  let f: Awaited<ReturnType<typeof downloadOriginal>>;
  if (data.kind === 'pdf') {
    try { f = await downloadOriginal(String(own.data.provider_invoice_id), 'pdf'); }
    catch { throw new Error("Le PDF transmis par la plateforme n'est pas encore disponible : patientez un instant et réessayez."); }
    let b = ''; for (let i = 0; i < f.bytes.length; i += 0x8000) b += String.fromCharCode(...f.bytes.subarray(i, i + 0x8000));
    return { base64: Buffer.from(b, 'binary').toString('base64'), contentType: f.contentType };
  }
  try { f = await downloadOriginal(String(own.data.provider_invoice_id), 'legal'); }
  catch (e) {
    if (!(e instanceof Error) || e.message !== 'LEGAL_NOT_READY') throw e;
    // Pas de document légal (facture simplifiée à un particulier, ou pas encore partie) : PDF de la facture généré par la plateforme.
    try { f = await downloadOriginal(String(own.data.provider_invoice_id), 'pdf'); }
    catch { throw new Error("La plateforme n'a pas encore produit le fichier de cette facture. Patientez quelques minutes, actualisez le statut puis réessayez ; si le statut reste « Créée », utilisez « Relancer l'envoi »."); }
  }
  let bin = ''; for (let i = 0; i < f.bytes.length; i += 0x8000) bin += String.fromCharCode(...f.bytes.subarray(i, i + 0x8000));
  return { base64: Buffer.from(bin, 'binary').toString('base64'), contentType: f.contentType };
});
