import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { projectStatuses, quoteStatuses } from "./follow-up";
import type { BusinessRow } from "@/types/btp";
import { statusError } from "./company-status";
const tableSchema = z.enum(["clients","projects","quotes","invoices","expenses","timesheets","subcontractors","inventory","equipment","safety_duerp","waste_bsdd","site_logs","employees","works","vehicles","reminders","supplier_rebates","safety_fds","signature_dossiers","stock_movements"]);
export type BusinessTable = z.infer<typeof tableSchema>;
export const getCompany = createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async({context}) => {
  const {data,error} = await context.supabase.from("companies").select("*").order("created_at").limit(1).maybeSingle(); if(error) throw new Error(error.message); return data;
});
const companySchema = z.object({logo_data:z.string().max(200000).regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/).nullable().optional(),name:z.string().min(2),siret:z.string().regex(/^(\d{14})?$/, "Le SIRET doit contenir 14 chiffres (ou rester vide en attendant l’immatriculation)"),address:z.string().default(""),email:z.string().email(),phone:z.string().default(""),iban:z.string().default(""),bic:z.string().default(""),bank_name:z.string().default(""),tva_number:z.string().default(""),decennale_insurer:z.string().default(""),decennale_policy:z.string().default(""),rc_pro_policy:z.string().default(""),qualibat_number:z.string().default(""),tax_regime:z.enum(["micro_acre","micro_classique","societe_is","ei_reel"]),tva_regime:z.enum(["franchise","reel"]),urssaf_rate:z.number().min(0).max(100),safety_cushion:z.number().min(0),acre:z.boolean(),tva_rate:z.union([z.literal(0),z.literal(5.5),z.literal(10),z.literal(20)]),material_markup:z.number().min(0).default(30),bank_balance:z.number().default(0),onboarding_complete:z.boolean(),liberatory_tax:z.boolean().default(false),liberatory_rate:z.number().min(0).max(100).default(1.7),cfe_provision_rate:z.number().min(0).max(100).default(1.5),trades:z.string().default(""),legal_form:z.string().min(1,"Choisissez votre statut juridique"),tva_periodicity:z.enum(["mensuelle","trimestrielle","annuelle_simplifiee"]).nullable().default(null),rcs:z.string().default(""),insurance_zone:z.string().default(""),retention_rate:z.number().min(0).max(5).default(5),payment_delay_days:z.number().int().min(0).max(60).default(30),deposit_rate:z.number().min(0).max(100).default(30),recovery_indemnity:z.number().min(0).default(40),franchise_mention:z.string().default("TVA non applicable, art. 293 B du CGI"),reverse_charge_mention:z.string().default("Autoliquidation de la TVA - Art. 283-2 nonies du CGI"),tva_regime_since:z.string().nullable().default(null)});
export const saveCompany = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>companySchema.parse(input)).handler(async({data:parsed,context}) => {
  const problem=statusError(parsed); if(problem) throw new Error(problem);
  const data={...parsed,tva_periodicity:parsed.tva_regime==="reel"?parsed.tva_periodicity:null,status_confirmed_at:new Date().toISOString()};
  const {data:existing,error:readError}=await context.supabase.from("companies").select("id,profile_locked_at").eq("owner_id",context.userId).maybeSingle(); if(readError) throw new Error(readError.message);
  if(existing?.profile_locked_at) throw new Error(PROFILE_LOCKED_MESSAGE);
  const {logo_data,...withoutLogo}=data; const clean=logo_data===undefined?withoutLogo:{...withoutLogo,logo_data};
  const result = existing ? await context.supabase.from("companies").update(clean).eq("id",existing.id).select().single() : await context.supabase.from("companies").insert({...clean,owner_id:context.userId}).select().single();
  if(result.error) throw new Error(result.error.message); return result.data;
});
export const listBusiness = createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>z.object({table:tableSchema,companyId:z.string().uuid()}).parse(input)).handler(async({data,context})=>{
  const {data:rows,error}=await context.supabase.from(data.table).select("*").eq("company_id",data.companyId).order("created_at",{ascending:false}); if(error) throw new Error(error.message); return rows as BusinessRow[];
});
const rowSchema=z.object({table:tableSchema,companyId:z.string().uuid(),id:z.string().uuid().optional(),name:z.string().min(1),status:z.string().default("À suivre"),category:z.string().default(""),amount:z.number().min(0).default(0),quantity:z.number().min(0).default(0),notes:z.string().default(""),projectId:z.string().uuid().nullable().default(null),clientId:z.string().uuid().nullable().default(null),siret:z.string().default(""),address:z.string().default(""),creditLimit:z.number().min(0).nullable().default(null),clientType:z.enum(["particulier","professionnel","public"]).default("particulier"),firstName:z.string().default(""),email:z.union([z.string().email(),z.literal("")]).default(""),phone:z.string().default(""),city:z.string().default(""),markup:z.number().min(0).default(30),vip:z.boolean().optional(),dueDate:z.string().nullable().default(null),entryDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),details:z.record(z.union([z.string(),z.number(),z.boolean()])).default({}),lines:z.array(z.object({name:z.string(),quantity:z.number().min(0),unitPrice:z.number().min(0),progress:z.number().min(0).max(100),previousProgress:z.number().min(0).max(100),vatRate:z.number()})).default([])});
export const saveBusiness = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>rowSchema.parse(input)).handler(async({data,context})=>{
  if(data.table==='projects') projectStatuses.includes(data.status as typeof projectStatuses[number]) || (()=>{throw new Error('Statut chantier invalide');})();
  if(data.table==='quotes' && !quoteStatuses.includes(data.status as typeof quoteStatuses[number])) throw new Error('Statut devis invalide');
  const base={company_id:data.companyId,name:data.name,notes:data.notes};
  let result;
  if(data.table==="clients") {
    const values={...base,siret:data.siret,address:data.address,client_type:data.clientType,credit_limit_ttc:data.creditLimit,first_name:data.firstName,email:data.email,phone:data.phone,city:data.city,material_markup:data.markup,...(data.vip===undefined?{}:{vip:data.vip})};
    result=data.id ? await context.supabase.from("clients").update(values).eq("id",data.id).eq("company_id",data.companyId).select().single() : await context.supabase.from("clients").insert(values).select().single();
  } else if(data.table==="projects") {
    const values={...base,code:`CHT-${crypto.randomUUID().slice(0,8).toUpperCase()}`,client_id:data.clientId,budget_ht:data.amount,status:data.status};
    result=data.id ? await context.supabase.from("projects").update(values).eq("id",data.id).eq("company_id",data.companyId).select().single() : await context.supabase.from("projects").insert(values).select().single();
  } else if(data.table==="quotes" || data.table==="invoices") {
    const values={...base,number:`${data.table==="quotes"?"DEV":"FAC"}-${crypto.randomUUID().slice(0,8).toUpperCase()}`,project_id:data.projectId,client_id:data.clientId,total_ht:data.lines.length ? Math.round(data.lines.reduce((s,l)=>s+l.quantity*l.unitPrice,0)*100)/100 : data.amount,lines:data.lines,status:data.status};
    result=data.id ? await context.supabase.from(data.table).update(values).eq("id",data.id).eq("company_id",data.companyId).select().single() : await context.supabase.from(data.table).insert(values).select().single();
  } else if(data.table==="expenses") {
    const values={...base,project_id:data.projectId,amount_ht:data.amount,category:data.category};
    result=data.id ? await context.supabase.from("expenses").update(values).eq("id",data.id).eq("company_id",data.companyId).select().single() : await context.supabase.from("expenses").insert(values).select().single();
  } else if(data.table==="signature_dossiers") {
    if(data.id) throw new Error("Le dossier de signature est immuable"); result=await context.supabase.from("signature_dossiers").insert({company_id:data.companyId,name:data.name}).select().single();
  } else {
    const values={...base,project_id:data.projectId,status:data.status,amount_ht:data.amount,quantity:data.quantity,category:data.category,due_date:data.dueDate,details:data.details,...(data.entryDate?{entry_date:data.entryDate}:{})};
    result=data.id ? await context.supabase.from(data.table).update(values).eq("id",data.id).eq("company_id",data.companyId).select().single() : await context.supabase.from(data.table).insert(values).select().single();
  }
  if(result.error) throw new Error(result.error.message); return result.data;
});
export const deleteBusiness=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>z.object({table:tableSchema,companyId:z.string().uuid(),id:z.string().uuid()}).parse(input)).handler(async({data,context})=>{
  if(data.table==="signature_dossiers") throw new Error("Dossier immuable"); const {error}=await context.supabase.from(data.table).delete().eq("company_id",data.companyId).eq("id",data.id); if(error)throw new Error(error.message); return {ok:true};
});
const statusSchema=z.object({legal_form:z.string(),tax_regime:z.enum(["micro_acre","micro_classique","societe_is","ei_reel"]),tva_regime:z.enum(["franchise","reel"]),tva_periodicity:z.enum(["mensuelle","trimestrielle","annuelle_simplifiee"]).nullable(),tva_regime_since:z.string().nullable().default(null),tva_due_day:z.number().int().min(1).max(31).nullable().default(null)});
export const PROFILE_LOCKED_MESSAGE="Informations verrouillées : pour toute modification, contactez le support et fournissez un justificatif.";

/**
 * Validation définitive des informations de l'entreprise (identité légale, assurances, fiscalité, facturation, statut du dirigeant) : après cela, plus aucune modification
 * depuis l'application (blocage aussi dans la base). Réservé au dirigeant ; seul le support déverrouille, sur justificatif.
 */
export const lockCompanyProfile = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).handler(async({context}) => {
  const {data:co,error}=await context.supabase.from("companies").select("id,name,siret,email,legal_form,tax_regime,tva_regime,urssaf_rate,status_confirmed_at,trades_confirmed_at,profile_locked_at").eq("owner_id",context.userId).maybeSingle();
  if(error) throw new Error(error.message);
  if(!co) throw new Error("Entreprise introuvable : seul le dirigeant peut valider.");
  if(co.profile_locked_at) return {ok:true,lockedAt:co.profile_locked_at as string};
  if(!co.name||!/^(\d{14})?$/.test(co.siret??"")||!co.email||!co.legal_form||!co.tax_regime||!co.tva_regime||co.urssaf_rate===null||!co.status_confirmed_at||!co.trades_confirmed_at) throw new Error("Complétez et enregistrez d’abord les 4 étapes (identité, statut fiscal, activité) avant de valider définitivement.");
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const at=new Date().toISOString();
  const r=await supabaseAdmin.from("companies").update({profile_locked_at:at,profile_locked_by:context.userId} as never).eq("id",co.id).is("profile_locked_at" as never,null);
  if(r.error) throw new Error("Validation impossible, réessayez.");
  return {ok:true,lockedAt:at};
});

/** Confirmation obligatoire du statut (forme juridique, régime fiscal, TVA, périodicité) : configure le livre de comptes / la comptabilité FEC et la TVA. */
export const saveCompanyStatus = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>statusSchema.parse(input)).handler(async({data,context}) => {
  const problem=statusError(data); if(problem) throw new Error(problem);
  const {data:existing,error:readError}=await context.supabase.from("companies").select("id,profile_locked_at").eq("owner_id",context.userId).maybeSingle(); if(readError) throw new Error(readError.message);
  if(!existing) throw new Error("Entreprise introuvable : seul le propriétaire peut confirmer le statut.");
  if(existing.profile_locked_at) throw new Error(PROFILE_LOCKED_MESSAGE);
  const result=await context.supabase.from("companies").update({...data,acre:data.tax_regime==="micro_acre",tva_periodicity:data.tva_regime==="reel"?data.tva_periodicity:null,tva_due_day:data.tva_regime==="reel"&&data.tva_periodicity!=="annuelle_simplifiee"?data.tva_due_day:null,status_confirmed_at:new Date().toISOString()}).eq("id",existing.id).select().single();
  if(result.error) throw new Error(result.error.message); return result.data;
});

/** Activité : métiers exercés et, pour une société, statut du dirigeant et mode de rémunération. Réponse obligatoire (écran bloquant). */
export const saveActivity = createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>z.object({trades:z.array(z.string()).min(1,"Choisissez au moins un métier").max(14),dirigeant_status:z.enum(["","exploitant","tns","assimile_salarie"]),dirigeant_pay:z.enum(["","remuneration","dividendes","les_deux","aucune"]),has_employees:z.boolean(),micro_activity:z.enum(["","services","vente","mixte"]).default(""),micro_services_share:z.number().min(0).max(100).nullable().default(null),employees:z.array(z.object({firstName:z.string().trim().min(1,"Prénom obligatoire").max(80),lastName:z.string().trim().min(1,"Nom obligatoire").max(80),jobTitle:z.string().trim().max(120).default(""),hireDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),contractType:z.enum(["CDI","CDD","Intérim","Apprentissage","Professionnalisation","Autre"]).nullable().default(null)})).max(30).default([])}).parse(input)).handler(async({data,context}) => {
  const { normalizeTrades } = await import("./trades");
  const keys=normalizeTrades(data.trades); if(!keys) throw new Error("Métiers non reconnus : choisissez dans la liste (jusqu’à 8 métiers, ou tous corps d’état).");
  const {data:existing,error:readError}=await context.supabase.from("companies").select("id,legal_form,tax_regime,profile_locked_at").eq("owner_id",context.userId).maybeSingle(); if(readError) throw new Error(readError.message);
  if(!existing) throw new Error("Entreprise introuvable : seul le propriétaire peut renseigner l’activité.");
  if(existing.profile_locked_at) throw new Error(PROFILE_LOCKED_MESSAGE);
  const { legalKind } = await import("./company-status"); const kind=legalKind(existing.legal_form);
  const isMicro=String(existing.tax_regime??"").startsWith("micro"); if(isMicro&&!data.micro_activity) throw new Error("Précisez la nature de votre activité (services, vente ou mixte)."); if(isMicro&&data.micro_activity==="mixte"&&data.micro_services_share===null) throw new Error("Activité mixte : indiquez la part estimée de prestations de services (en %).");
  let status=data.dirigeant_status, pay=data.dirigeant_pay;
  if(kind==="societe"){ if(!status||status==="exploitant") throw new Error("Précisez le statut du dirigeant."); if(!pay) throw new Error("Précisez comment le dirigeant est rémunéré (rémunération, dividendes…)."); }
  else { status="exploitant"; pay=""; }
  const result=await context.supabase.from("companies").update({trade_keys:keys,dirigeant_status:status,dirigeant_pay:pay,trades_confirmed_at:new Date().toISOString(),has_employees:data.has_employees,micro_activity:isMicro?data.micro_activity:null,micro_services_share:isMicro&&data.micro_activity==="mixte"?data.micro_services_share:null}).eq("id",existing.id).select().single();
  if(result.error) throw new Error(result.error.message);
  if(data.has_employees&&data.employees.length){
    // Fiches créées à l'inscription : nom, poste, embauche, contrat. Ni salaire ni numéro de sécurité sociale (à saisir dans la fiche). Les noms déjà présents ne sont pas recréés.
    const { fullName } = await import("./employee"); const db=context.supabase as unknown as import("@supabase/supabase-js").SupabaseClient;
    const have=await db.from("employees").select("name").eq("company_id",existing.id); if(have.error) throw new Error(have.error.message);
    const names=new Set((have.data??[]).map((r:{name:string})=>r.name.toLocaleLowerCase("fr-FR")));
    const rows=data.employees.map(e=>({company_id:existing.id,name:fullName(e.firstName,e.lastName),first_name:e.firstName,last_name:e.lastName.toLocaleUpperCase("fr-FR"),job_title:e.jobTitle,hire_date:e.hireDate,contract_type:e.contractType,employment_status:"actif"})).filter(r=>!names.has(r.name.toLocaleLowerCase("fr-FR")));
    if(rows.length){const ins=await db.from("employees").insert(rows); if(ins.error) throw new Error("Salariés non enregistrés : "+ins.error.message);}
  }
  return result.data;
});
