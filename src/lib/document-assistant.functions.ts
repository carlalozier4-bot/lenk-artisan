import {createServerFn} from '@tanstack/react-start';
import {z} from 'zod';
import {requireSupabaseAuth} from '@/integrations/supabase/auth-middleware';
const resultSchema=z.object({title:z.string(),body:z.string(),lines:z.array(z.object({name:z.string().min(1),quantity:z.number().min(0),unitPrice:z.number().min(0),vatRate:z.union([z.literal(0),z.literal(5.5),z.literal(10),z.literal(20)])}))});
export const draftBTPDocument=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({companyId:z.string().uuid(),projectId:z.string().uuid().nullable(),kind:z.enum(['chat','quote','contract','dgd','lrar']),description:z.string().min(10).max(6000)}).parse(v)).handler(async({data,context})=>{
 const company=await context.supabase.from('companies').select('id,name,siret,address,email,phone,tva_rate').eq('id',data.companyId).single();if(company.error)throw new Error('Entreprise inaccessible');
 const project=data.projectId?await context.supabase.from('projects').select('id,name,code,budget_ht,notes').eq('company_id',data.companyId).eq('id',data.projectId).single():null;if(project?.error)throw new Error('Chantier inaccessible');
 const invoices=data.projectId?await context.supabase.from('invoices').select('number,total_ht,payable_ttc,status,notes').eq('company_id',data.companyId).eq('project_id',data.projectId):null;if(invoices?.error)throw new Error('Factures inaccessibles');
  const {askClaude}=await import('@/lib/ai.server');
 const raw=await askClaude({
  supabase:context.supabase,companyId:data.companyId,kind:'document_'+data.kind,schemaName:'btp_draft',
  system:"Prépare en français une réponse ou un projet de document pour un négoce automobile de véhicules d'occasion, à relire par un professionnel. kind = chat : réponds à la question ; quote : bon de commande VO (véhicule avec immatriculation, VIN et kilométrage, prix TTC, forfait carte grise, garantie commerciale, acompte et solde, mention « Régime particulier – Biens d'occasion » si TVA sur marge) ; contract : conditions générales de vente VO ou contrat de dépôt-vente (prix net vendeur, commission, durée, frais, garantie légale de conformité, médiateur de la consommation) ; dgd : annonce du véhicule pour Leboncoin, La Centrale ou le site (titre accrocheur, description, équipements, kilométrage, date de mise en circulation, contrôle technique, garantie) ; lrar : courrier recommandé. Ne jamais inventer de prix, de date, de kilométrage ni de numéro : les inconnus sont signalés [à compléter]. Pour un bon de commande, n'extraire que les montants explicitement fournis ; sinon laisser 0 et signaler [à compléter]. Ne présenter aucun document comme certifié ni comme un conseil juridique. lines est vide sauf pour quote.",
  content:JSON.stringify({kind:data.kind,description:data.description,company:company.data,project:project?.data,invoices:invoices?.data}),
  schema:{type:'object',properties:{title:{type:'string'},body:{type:'string'},lines:{type:'array',items:{type:'object',properties:{name:{type:'string'},quantity:{type:'number'},unitPrice:{type:'number'},vatRate:{type:'number',enum:[0,5.5,10,20]}},required:['name','quantity','unitPrice','vatRate'],additionalProperties:false}}},required:['title','body','lines'],additionalProperties:false},
 });
 return resultSchema.parse(raw);
});
