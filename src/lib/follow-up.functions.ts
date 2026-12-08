import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { quoteStatuses } from './follow-up';
export const saveReminderTemplates = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid(),templates:z.object({'-3':z.string().min(1).max(5000),'0':z.string().min(1).max(5000),'7':z.string().min(1).max(5000),'15':z.string().min(1).max(5000),'30':z.string().min(1).max(5000).optional(),'45':z.string().min(1).max(5000).optional(),'60':z.string().min(1).max(5000).optional()})}).parse(v)).handler(async({data,context})=>{
 const result=await context.supabase.from('companies').update({reminder_templates:data.templates}).eq('id',data.companyId).eq('owner_id',context.userId).select('id').single();if(result.error)throw new Error('Seul le dirigeant peut modifier les modèles');return result.data;
});
export const getFollowUp = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid()}).parse(v)).handler(async({data,context})=>{
  const receipts=await context.supabase.from('invoice_receipts').select('*').eq('company_id',data.companyId);
  const declarations=await context.supabase.from('fiscal_declarations').select('*').eq('company_id',data.companyId);
  if(receipts.error||declarations.error)throw new Error('Encaissements ou déclarations inaccessibles');
  return {receipts:receipts.data,declarations:declarations.data};
});
export const saveReceipt=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid(),invoiceId:z.string().uuid(),amountTTC:z.number().positive(),amountHT:z.number().min(0),date:z.string().date()}).refine(v=>v.amountHT<=v.amountTTC,'HT supérieur au TTC').parse(v)).handler(async({data,context})=>{
 const result=await context.supabase.from('invoice_receipts').insert({company_id:data.companyId,invoice_id:data.invoiceId,amount_ttc:data.amountTTC,amount_ht:data.amountHT,received_on:data.date}).select().single();if(result.error)throw new Error(result.error.message);return result.data;
});
export const saveDeclaration=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid(),month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),rate:z.number().min(0).max(100),status:z.enum(['À préparer','Déclaré','Payé'])}).parse(v)).handler(async({data,context})=>{
 const result=await context.supabase.from('fiscal_declarations').upsert({company_id:data.companyId,month:data.month,contribution_rate:data.rate,status:data.status},{onConflict:'company_id,month'}).select().single();if(result.error)throw new Error(result.error.message);return result.data;
});
export const setQuoteStatus=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid(),id:z.string().uuid(),status:z.enum(quoteStatuses)}).parse(v)).handler(async({data,context})=>{
 const result=await context.supabase.from('quotes').update({status:data.status}).eq('company_id',data.companyId).eq('id',data.id).select().single();if(result.error)throw new Error(result.error.message);return result.data;
});
export const saveSenderIdentity=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid(),name:z.string().min(1),email:z.union([z.string().email(),z.literal('')]),replyTo:z.union([z.string().email(),z.literal('')])}).parse(v)).handler(async({data,context})=>{
 const cur=await context.supabase.from('companies').select('sender_locked_at').eq('id',data.companyId).eq('owner_id',context.userId).maybeSingle();
 if(cur.data?.sender_locked_at)throw new Error('Identité d’expédition verrouillée : pour toute modification, contactez le support et fournissez un justificatif.');
 const result=await context.supabase.from('companies').update({sender_name:data.name,sender_email_requested:data.email,reply_to_email:data.replyTo}).eq('id',data.companyId).eq('owner_id',context.userId).select('id').single();if(result.error)throw new Error('Seul le dirigeant peut modifier cette identité');return result.data;
});
export const saveLatePaymentRate = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid(),rate:z.number().min(0).max(100)}).parse(v)).handler(async({data,context})=>{
 const result=await context.supabase.from('companies').update({late_payment_rate:data.rate}).eq('id',data.companyId).eq('owner_id',context.userId).select('id').single();
 if(result.error)throw new Error('Seul le dirigeant peut modifier ce taux');return result.data;
});
export const getFiscalRules = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const result = await context.supabase.from('fiscal_rules').select('key,value,valid_from,valid_to,label,source');
  if (result.error) throw new Error('Règles fiscales inaccessibles');
  return result.data;
});

export const saveFiscalSettings = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({
  companyId: z.string().uuid(),
  vatRegime: z.enum(['franchise', 'reel']),
  urssafRate: z.number().min(0).max(100),
  acre: z.boolean(),
  liberatoryTax: z.boolean(),
  liberatoryRate: z.number().min(0).max(100),
  cfeRate: z.number().min(0).max(100),
  safetyCushion: z.number().min(0),
  bankBalance: z.number(),
}).refine((x) => !x.liberatoryTax || x.liberatoryRate <= x.urssafRate, 'Le versement libératoire ne peut pas dépasser le taux combiné').parse(v)).handler(async ({ data, context }) => {
  const result = await context.supabase.from('companies').update({
    tva_regime: data.vatRegime, urssaf_rate: data.urssafRate, acre: data.acre,
    liberatory_tax: data.liberatoryTax, liberatory_rate: data.liberatoryRate, cfe_provision_rate: data.cfeRate,
    safety_cushion: data.safetyCushion, bank_balance: data.bankBalance,
  }).eq('id', data.companyId).eq('owner_id', context.userId).select('id').single();
  if (result.error) throw new Error('Enregistrement impossible');
  return result.data;
});

type Loose = import('@supabase/supabase-js').SupabaseClient;
export const listOwnerAlerts = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as Loose;
  const r = await db.from('owner_alerts').select('id,kind,title,message,created_at').eq('company_id', data.companyId).is('resolved_at', null).order('created_at', { ascending: false }).limit(50);
  if (r.error) throw new Error('Alertes inaccessibles');
  return r.data as { id: string; kind: string; title: string; message: string; created_at: string }[];
});
export const resolveOwnerAlert = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), id: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as Loose;
  const r = await db.from('owner_alerts').update({ resolved_at: new Date().toISOString() }).eq('id', data.id).eq('company_id', data.companyId).select('id').single();
  if (r.error) throw new Error('Alerte introuvable');
  return r.data;
});
export const saveAutoReminders = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), enabled: z.boolean() }).parse(v)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as Loose;
  const r = await db.from('companies').update({ auto_reminders: data.enabled }).eq('id', data.companyId).eq('owner_id', context.userId).select('id').single();
  if (r.error) throw new Error('Seul le dirigeant peut modifier ce réglage');
  return r.data;
});
export const listReminderLog = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v)).handler(async ({ data, context }) => {
  const db = context.supabase as unknown as Loose;
  const r = await db.from('invoice_reminder_log').select('invoice_id,level,channel,automatic,sent_at').eq('company_id', data.companyId).order('sent_at', { ascending: false }).limit(300);
  if (r.error) throw new Error('Historique inaccessible');
  return r.data as { invoice_id: string; level: string; channel: string; automatic: boolean; sent_at: string }[];
});

/** Verrouille l'identité d'expédition (dirigeant). Seul le support peut ensuite la déverrouiller, sur justificatif. */
export const lockSenderIdentity=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid()}).parse(v)).handler(async({data,context})=>{
 const co=await context.supabase.from('companies').select('id,sender_name,sender_locked_at').eq('id',data.companyId).eq('owner_id',context.userId).maybeSingle();
 if(co.error||!co.data)throw new Error('Seul le dirigeant peut verrouiller cette identité');
 if(co.data.sender_locked_at)return {ok:true,lockedAt:co.data.sender_locked_at as string};
 if(!String(co.data.sender_name??'').trim())throw new Error('Enregistrez d’abord le nom d’expédition.');
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const at=new Date().toISOString();
 const r=await supabaseAdmin.from('companies').update({sender_locked_at:at,sender_locked_by:context.userId} as never).eq('id',co.data.id).is('sender_locked_at' as never,null);
 if(r.error)throw new Error('Verrouillage impossible, réessayez.');
 return {ok:true,lockedAt:at};
});
