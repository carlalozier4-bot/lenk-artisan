import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { setResponseHeader } from '@tanstack/react-start/server';
import { hashPortalToken,portalTokenSchema,portalDataSchema,paymentUrlSchema,portalExpiry,portalSpaceSchema } from './client-portal';
export const createPortalLink=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid(),projectId:z.string().uuid()}).parse(v)).handler(async({data,context})=>{
 const owner=await context.supabase.rpc('is_company_owner',{_company:data.companyId});if(!owner.data)throw new Error('Seul le dirigeant peut partager un chantier');
 const token=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(v=>v.toString(16).padStart(2,'0')).join('');
 const proj=await context.supabase.from('projects').select('end_date').eq('company_id',data.companyId).eq('id',data.projectId).maybeSingle();
 const expires=portalExpiry((proj.data as {end_date?:string|null}|null)?.end_date,Date.now()).toISOString();
 const result=await context.supabase.from('client_portal_links').insert({company_id:data.companyId,project_id:data.projectId,token_hash:await hashPortalToken(token),expires_at:expires}).select('id').single();if(result.error)throw new Error('Lien non créé');return {token,id:result.data.id,expires};
});
export const revokePortalLink=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid(),projectId:z.string().uuid()}).parse(v)).handler(async({data,context})=>{const r=await context.supabase.from('client_portal_links').update({revoked_at:new Date().toISOString()}).eq('company_id',data.companyId).eq('project_id',data.projectId).is('revoked_at',null);if(r.error)throw new Error('Révocation impossible');return {revoked:true};});
export const configurePortalInvoice=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid(),invoiceId:z.string().uuid(),visible:z.boolean(),url:paymentUrlSchema}).parse(v)).handler(async({data,context})=>{const r=await context.supabase.rpc('configure_portal_invoice',{_company:data.companyId,_invoice:data.invoiceId,_visible:data.visible,_url:data.url});if(r.error)throw new Error('Partage réservé au dirigeant et aux factures émises');return {saved:true};});
export const readPortal=createServerFn({method:'POST'}).inputValidator((v:unknown)=>z.object({token:portalTokenSchema}).parse(v)).handler(async({data})=>{
 setResponseHeader('Cache-Control','private, no-store');
 const {createClient}=await import('@supabase/supabase-js');const key=process.env['SUPABASE_PUBLISHABLE_KEY'];const url=process.env['SUPABASE_URL'];if(!key||!url)throw new Error('Portail indisponible');
 const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>{const headers=new Headers(init?.headers);if(key.startsWith('sb_'))headers.delete('Authorization');headers.set('apikey',key);return fetch(input,{...init,headers});}}});
 const hash=await hashPortalToken(data.token);
 // Lien d'un chantier, sinon lien unique du client : même affichage, une liste de chantiers.
 const single=await client.rpc('read_client_portal',{_hash:hash});
 let items:Array<ReturnType<typeof portalDataSchema.parse>>;
 if(!single.error&&single.data){items=[portalDataSchema.parse(single.data)];}
 else{const space=await client.rpc('read_client_space',{_hash:hash});if(space.error||!space.data)throw new Error('Lien invalide, expiré ou révoqué');const parsed=portalSpaceSchema.parse(space.data);items=parsed.projects.map(p=>({company:parsed.company,...p}));}
 // Capability has been verified by the scoped RPC before privileged signing.
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {withVipLock}=await import('./client-vip.server');
 const locked=await withVipLock(supabaseAdmin as never,items);
 const {attachReports}=await import('./portal-reports.server');
 const withReports=await attachReports(supabaseAdmin as never,locked);
 return Promise.all(withReports.map(async item=>{const photos=await Promise.all(item.photos.map(async photo=>{const r=await supabaseAdmin.storage.from(photo.bucket).createSignedUrl(photo.path,60);return {...photo,url:r.data?.signedUrl??''};}));return {...item,photos:photos.filter(p=>p.url)};}));
});
export const setPhotosAutoShare=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid(),projectId:z.string().uuid(),enabled:z.boolean()}).parse(v)).handler(async({data,context})=>{
 const owner=await context.supabase.rpc('is_company_owner',{_company:data.companyId});if(!owner.data)throw new Error('Seul le dirigeant peut modifier ce réglage');
 const r=await context.supabase.from('projects').update({photos_auto_share:data.enabled} as never).eq('company_id',data.companyId).eq('id',data.projectId).select('id').maybeSingle();
 if(r.error||!r.data)throw new Error('Réglage non enregistré');return {ok:true};
});

export const createClientSpaceLink=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid(),clientId:z.string().uuid()}).parse(v)).handler(async({data,context})=>{
 const owner=await context.supabase.rpc('is_company_owner',{_company:data.companyId});if(!owner.data)throw new Error('Seul le dirigeant peut partager un espace client');
 const token=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(v=>v.toString(16).padStart(2,'0')).join('');
 const r=await context.supabase.from('client_space_links' as never).insert({company_id:data.companyId,client_id:data.clientId,token_hash:await hashPortalToken(token)} as never).select('id').single();
 if(r.error)throw new Error('Lien non créé');return {token};
});
export const revokeClientSpaceLinks=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid(),clientId:z.string().uuid()}).parse(v)).handler(async({data,context})=>{
 const owner=await context.supabase.rpc('is_company_owner',{_company:data.companyId});if(!owner.data)throw new Error('Seul le dirigeant peut révoquer');
 const r=await context.supabase.from('client_space_links' as never).update({revoked_at:new Date().toISOString()} as never).eq('company_id',data.companyId).eq('client_id',data.clientId).is('revoked_at',null);
 if(r.error)throw new Error('Révocation impossible');return {ok:true};
});

/** Chantiers VIP activés ce mois-ci (heure de Paris) face au quota de l'offre. */
async function vipQuotaFor(companyId:string){
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const db=supabaseAdmin as never as import('@supabase/supabase-js').SupabaseClient;
 const {parisMonthStartIso}=await import('./vip-quota');
 const co=await db.from('companies').select('plan,vip_credits').eq('id',companyId).maybeSingle();
 const plan=String((co.data as {plan?:string|null}|null)?.plan??'essai');
 const credits=Number((co.data as {vip_credits?:number|null}|null)?.vip_credits??0);
 const lim=await db.from('vip_plan_limits').select('included_chantiers,extra_price_cents').eq('plan',plan).maybeSingle();
 const l=(lim.data as {included_chantiers:number;extra_price_cents:number}|null)??{included_chantiers:2,extra_price_cents:200};
 const cnt=await db.from('projects').select('id',{count:'exact',head:true}).eq('company_id',companyId).gte('vip_activated_at',parisMonthStartIso(new Date()));
 return {used:cnt.count??0,included:l.included_chantiers,extraEur:l.extra_price_cents/100,credits};
}
export const getVipQuota=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid()}).parse(v)).handler(async({data,context})=>{
 const member=await context.supabase.from('companies').select('id').eq('id',data.companyId).maybeSingle();if(!member.data)throw new Error('Entreprise introuvable');
 return vipQuotaFor(data.companyId);
});
export const setProjectVip=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid(),projectId:z.string().uuid(),required:z.boolean(),url:paymentUrlSchema,paid:z.boolean().optional(),confirmExtra:z.boolean().default(false)}).parse(v)).handler(async({data,context})=>{
 const owner=await context.supabase.rpc('is_company_owner',{_company:data.companyId});if(!owner.data)throw new Error('Seul le dirigeant peut modifier l’option VIP');
 if(data.required&&!data.url)throw new Error('Indiquez votre lien de paiement (https) pour activer l’option VIP payante');
 const cur=await context.supabase.from('projects').select('vip_required').eq('company_id',data.companyId).eq('id',data.projectId).maybeSingle();
 const wasRequired=Boolean((cur.data as {vip_required?:boolean}|null)?.vip_required);
 // Au-delà du quota du mois, le supplément n'est facturé qu'après confirmation explicite du prix par le dirigeant.
 if(data.required&&!wasRequired&&!data.confirmExtra){
  try{const q=await vipQuotaFor(data.companyId);if(q.used>=q.included)return {ok:false as const,needsConfirm:true as const,quota:q};}catch{/* quota illisible : on laisse la suite appliquer son propre calcul */}
 }
 const values={vip_required:data.required,vip_payment_url:data.url,...(data.required&&!wasRequired?{vip_activated_at:new Date().toISOString()}:{}),...(data.paid===undefined?{}:{vip_paid_at:data.paid?new Date().toISOString():null})};
 const r=await context.supabase.from('projects').update(values as never).eq('company_id',data.companyId).eq('id',data.projectId).select('id').maybeSingle();
 if(r.error||!r.data)throw new Error('Réglage non enregistré');
 // Chantiers VIP inclus dans l'offre : l'artisan est prévenu s'il dépasse le quota du mois (supplément unique par chantier).
 let quota:{used:number;included:number;extra:number;extraEur:number;creditUsed:boolean}|null=null;
 if(data.required&&!wasRequired){
  try{
   const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const db=supabaseAdmin as never as import('@supabase/supabase-js').SupabaseClient;
   const {vipOverage,parisMonthStartIso}=await import('./vip-quota');
   const co=await db.from('companies').select('plan').eq('id',data.companyId).maybeSingle();
   const plan=String((co.data as {plan?:string|null}|null)?.plan??'essai');
   const lim=await db.from('vip_plan_limits').select('included_chantiers,extra_price_cents').eq('plan',plan).maybeSingle();
   const l=(lim.data as {included_chantiers:number;extra_price_cents:number}|null)??{included_chantiers:2,extra_price_cents:200};
   const cnt=await db.from('projects').select('id',{count:'exact',head:true}).eq('company_id',data.companyId).gte('vip_activated_at',parisMonthStartIso(new Date()));
   const used=cnt.count??0,o=vipOverage({activated:used,included:l.included_chantiers,extraPriceCents:l.extra_price_cents});
   quota={used,included:l.included_chantiers,extra:o.extra,extraEur:l.extra_price_cents/100,creditUsed:false};
   // Ce chantier est au-delà du quota : un crédit VIP acheté d'avance est utilisé en priorité (une seule fois par chantier).
   let paidByCredit=false;
   if(o.extra>0){
    const pr0=await db.from('projects').select('vip_extra_billed_at').eq('id',data.projectId).eq('company_id',data.companyId).maybeSingle();
    if(!(pr0.data as {vip_extra_billed_at?:string|null}|null)?.vip_extra_billed_at){
     const c0=await db.rpc('vip_consume_credit',{_company:data.companyId});
     if(c0.data===true){paidByCredit=true;quota.creditUsed=true;await db.from('projects').update({vip_extra_billed_at:new Date().toISOString(),vip_extra_billing_error:null} as never).eq('id',data.projectId);}
    }
   }
   // Sinon : facturation automatique du supplément, après confirmation du prix (une seule fois par chantier).
   if(o.extra>0&&!paidByCredit&&process.env['STRIPE_SECRET_KEY']){
    try{
     const {billVipExtra,createCustomer}=await import('./stripe.server');const {PLANS}=await import('./billing');
     const pr=await db.from('projects').select('name,vip_extra_billed_at').eq('id',data.projectId).eq('company_id',data.companyId).maybeSingle();
     const proj=pr.data as {name?:string;vip_extra_billed_at?:string|null}|null;
     if(proj&&!proj.vip_extra_billed_at){
      const c=await db.from('companies').select('id,name,email,stripe_customer_id').eq('id',data.companyId).maybeSingle();
      const co2=c.data as {id:string;name:string;email:string;stripe_customer_id:string|null}|null;
      if(co2){
       let customerId=co2.stripe_customer_id;
       if(!customerId){customerId=(await createCustomer({companyId:co2.id,email:co2.email,name:co2.name})).id;await db.from('companies').update({stripe_customer_id:customerId} as never).eq('id',co2.id);}
       const subscription=(PLANS as Record<string,{mode:string}>)[plan]?.mode==='subscription';
       const res=await billVipExtra({projectId:data.projectId,projectName:proj.name??'Chantier',customerId,amountCents:l.extra_price_cents,subscription});
       await db.from('projects').update({vip_extra_billed_at:new Date().toISOString(),vip_extra_invoice_id:res.invoiceId,vip_extra_billing_error:null} as never).eq('id',data.projectId);
      }
     }
    }catch(e){
     await db.from('projects').update({vip_extra_billing_error:(e instanceof Error?e.message:'Erreur Stripe').slice(0,300)} as never).eq('id',data.projectId);
    }
   }
  }catch{quota=null;}
 }
 return {ok:true as const,needsConfirm:false as const,quota};
});
