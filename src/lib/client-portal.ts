import { z } from 'zod';
export const portalTokenSchema=z.string().regex(/^[a-f0-9]{64}$/);
export const paymentUrlSchema=z.union([z.literal(''),z.string().url().refine(value=>{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&u.hostname!=='localhost'&&!/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname);},'Lien de paiement HTTPS public requis')]);
export async function hashPortalToken(token:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(portalTokenSchema.parse(token))))).map(v=>v.toString(16).padStart(2,'0')).join('');}
export const portalDataSchema=z.object({company:z.object({name:z.string(),email:z.string(),phone:z.string()}),project:z.object({id:z.string(),name:z.string(),address:z.string(),progress:z.number(),status:z.string()}),photos:z.array(z.object({id:z.string(),path:z.string(),caption:z.string(),date:z.string(),bucket:z.enum(['company-documents','site-photos']).default('company-documents')})),invoices:z.array(z.object({id:z.string(),number:z.string(),name:z.string(),issueDate:z.string(),dueDate:z.string().nullable(),totalHT:z.number(),vat:z.number(),totalTTC:z.number(),payableTTC:z.number(),remainingTTC:z.number(),paymentUrl:z.string()}))});
export type PortalData=Omit<z.infer<typeof portalDataSchema>,'photos'> & {photos:(z.infer<typeof portalDataSchema>['photos'][number]&{url:string})[];vip?:{locked:boolean;paymentUrl:string};reports?:{id:string;date:string;text:string}[]};
const DAY=86400000;
/** Fin de validité de l'espace client : fin du chantier + 7 jours (les photos restent consultables), puis l'espace se ferme. Sans date de fin : 30 jours. Jamais moins de 7 jours après la création. */
export function portalExpiry(endDate:string|null|undefined,now:number):Date{
 const end=endDate?Date.parse(`${endDate}T00:00:00Z`):NaN;
 if(!Number.isFinite(end))return new Date(now+30*DAY);
 return new Date(Math.max(end+7*DAY,now+7*DAY));
}

/** Lien unique d'un client : une entrée par chantier encore ouvert (photos partagées et factures visibles comprises). */
export const portalSpaceSchema=z.object({company:portalDataSchema.shape.company,projects:z.array(z.object({project:portalDataSchema.shape.project,photos:portalDataSchema.shape.photos,invoices:portalDataSchema.shape.invoices}))});

export type VipState={required:boolean;paidAt:string|null;url:string};
/** Option VIP payante : tant qu'elle n'est pas réglée, avancement et photos sont masqués (les factures restent visibles : ce sont les règlements dus par le client). */
export function applyVipLock<T extends {project:{progress:number;status:string};photos:unknown[]}>(item:T,vip:VipState|undefined):T&{vip:{locked:boolean;paymentUrl:string}}{
 if(!vip||!vip.required||vip.paidAt)return {...item,vip:{locked:false,paymentUrl:''}};
 return {...item,project:{...item.project,progress:0,status:''},photos:[],vip:{locked:true,paymentUrl:vip.url}};
}
