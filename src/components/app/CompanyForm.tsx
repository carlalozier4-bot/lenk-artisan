import { useEffect, useRef, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Lock, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { saveCompany, lockCompanyProfile } from "@/lib/btp.functions";
import { supportMailto } from "@/lib/support";
import { LockedSaveButton } from "./ProfileLockActions";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { fileToLogoDataUrl } from "@/lib/logo-image";
import type { Company } from "@/types/btp";
import { TRADES } from "@/lib/trades";
import { LEGAL_FORMS, PERIODICITIES, statusError, statusConfirmed, taxRegimesFor } from "@/lib/company-status";

const FRANCHISE_MENTION = "TVA non applicable, art. 293 B du CGI";
const REVERSE_CHARGE_MENTION = "Autoliquidation de la TVA - Art. 283-2 nonies du CGI";
const STEPS = ["Identité légale", "Assurances & préfecture", "Fiscalité & pare-feu", "Facturation & mentions"];

export function CompanyForm({company,initial,onSaved}:{company:Company|null;initial?:{email?:string;name?:string;siret?:string;tax_regime?:string};onSaved?:()=>void}){
  const [step,setStep]=useState(company?4:1);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [saved,setSaved]=useState(false);
  const feedbackRef=useRef<HTMLParagraphElement>(null);
  useEffect(()=>{if(saved||error)feedbackRef.current?.scrollIntoView?.({behavior:"smooth",block:"center"});},[saved,error]);
  const [logoChanged,setLogoChanged]=useState(false);
  const save=useServerFn(saveCompany), lockFn=useServerFn(lockCompanyProfile);
  const [confirmLock,setConfirmLock]=useState(false);
  const lockedAt=company?.profile_locked_at??null, locked=Boolean(lockedAt);
  const qc=useQueryClient();
  const [values,setValues]=useState({
    name:company?.name??initial?.name??"", siret:company?.siret??initial?.siret??"", email:company?.email??initial?.email??"",
    address:company?.address??"", phone:company?.phone??"", iban:company?.iban??"", bic:company?.bic??"", bank_name:company?.bank_name??"",
    tva_number:company?.tva_number??"", trades:company?.trades??"", legal_form:LEGAL_FORMS.some(f=>f.value===company?.legal_form)?company?.legal_form??"":"", rcs:company?.rcs??"",
    decennale_insurer:company?.decennale_insurer??"", decennale_policy:company?.decennale_policy??"", insurance_zone:company?.insurance_zone??"",
    rc_pro_policy:company?.rc_pro_policy??"", qualibat_number:company?.qualibat_number??"",
    tax_regime:company?(statusConfirmed(company)?company.tax_regime:""):initial?.tax_regime??"", tva_regime:company?(statusConfirmed(company)?company.tva_regime:""):"", tva_periodicity:company?.tva_periodicity??"",
    tva_regime_since:company?.tva_regime_since??"",
    urssaf_rate:company?String(company.urssaf_rate):"", safety_cushion:company?.safety_cushion??10000,
    acre:company?.acre??initial?.tax_regime==="micro_acre", liberatory_tax:company?.liberatory_tax??false,
    liberatory_rate:company?.liberatory_rate??1.7, cfe_provision_rate:company?.cfe_provision_rate??1.5,
    tva_rate:company?.tva_rate??20, material_markup:company?.material_markup??30, bank_balance:company?.bank_balance??0,
    retention_rate:company?.retention_rate??0, payment_delay_days:company?.payment_delay_days??30, deposit_rate:company?.deposit_rate??0,
    recovery_indemnity:company?.recovery_indemnity??40,
    franchise_mention:company?.franchise_mention??FRANCHISE_MENTION, reverse_charge_mention:company?.reverse_charge_mention??REVERSE_CHARGE_MENTION,
    onboarding_complete:true, logo_data:(company?.logo_data??null) as string|null,
  });
  type Key=keyof typeof values;
  const set=(key:Key,value:string|number|boolean)=>{setSaved(false);setValues(v=>({...v,[key]:value}));};
  function field(key:Key,label:string,type="text",required=false,hint?:string){
    return <div key={key} className="min-w-0"><Label htmlFor={key}>{label}</Label>
      <Input id={key} type={type} required={required} min={type==="number"?0:undefined} step={type==="number"?"0.01":undefined}
        value={String(values[key])} onChange={e=>set(key,key==="urssaf_rate"||type!=="number"?e.target.value:Number(e.target.value))} className="mt-2 w-full min-w-0"/>
      {hint&&<p className="mt-2 text-xs text-muted-foreground">{hint}</p>}</div>;
  }
  const franchise=values.tva_regime==="franchise";
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(step<4){setStep(step+1);return;}
    if(locked)return;
    // Entreprise déjà créée : « Enregistrer » enregistre puis verrouille (après confirmation). Première création : simple enregistrement.
    if(company){setConfirmLock(true);return;}
    await persist();
  }
  /** Contrôles puis enregistrement des 4 étapes ; renvoie true si tout est enregistré. */
  async function persist():Promise<boolean>{
    setError("");
    const problem=statusError({...values,tva_periodicity:values.tva_periodicity||null});
    if(problem){setStep(values.legal_form?3:1);setError(problem);return false;}
    const rate=Number(values.urssaf_rate);
    if(values.urssaf_rate.trim()===""||!Number.isFinite(rate)||rate<0||rate>100){setStep(3);setError("Renseignez votre taux URSSAF applicable entre 0 et 100 %.");return false;}
    if(values.liberatory_tax&&Number(values.liberatory_rate)>rate){setStep(3);setError("Le versement libératoire ne peut pas dépasser le taux URSSAF combiné.");return false;}
    setBusy(true);
    try{
      const {logo_data,...rest}=values;
      await save({data:{...rest,...(logoChanged?{logo_data}:{}),urssaf_rate:rate,tva_regime_since:values.tva_regime_since||null,tva_periodicity:values.tva_regime==="reel"?values.tva_periodicity as "mensuelle"|"trimestrielle"|"annuelle_simplifiee":null}});
      setLogoChanged(false);
      await qc.invalidateQueries({queryKey:["company"]});
      await qc.invalidateQueries({queryKey:["follow-up"]});
      setSaved(true);onSaved?.();return true;
    }catch(err){setError(err instanceof Error?err.message:"Enregistrement indisponible");return false;}finally{setBusy(false);}
  }
  async function validateForGood(){
    setConfirmLock(false);
    if(!(await persist()))return;
    setBusy(true);
    try{await lockFn();await qc.invalidateQueries({queryKey:["company"]});setSaved(false);}
    catch(err){setError(err instanceof Error?err.message:"Validation indisponible");}finally{setBusy(false);}
  }
  return <form onSubmit={submit} onChange={()=>setSaved(false)} className="min-w-0 max-w-full space-y-6">
    <div><p className="mb-2 text-xs text-muted-foreground sm:hidden">Étape {step} sur {STEPS.length} : {STEPS[step-1]}</p><div className="grid grid-cols-4 gap-2">{STEPS.map((name,i)=><Button key={name} type="button" aria-current={step===i+1?"step":undefined} aria-label={`${i+1}. ${name}`} size="sm" variant={step===i+1?"default":"outline"} onClick={()=>setStep(i+1)} className="h-auto min-w-0 flex-col gap-0.5 whitespace-normal px-1 py-2 text-center leading-tight sm:flex-row sm:gap-1.5 sm:px-3"><span className="font-semibold">{i+1}<span className="hidden sm:inline">.</span></span><span className="hidden sm:inline">{name}</span></Button>)}</div></div>
    {locked&&<div role="status" className="rounded-lg border-2 border-amber-500 bg-amber-50 p-4 text-sm dark:bg-amber-950/20"><p className="flex items-center gap-2 font-semibold"><Lock className="h-4 w-4"/>Informations validées définitivement le {new Date(lockedAt as string).toLocaleDateString("fr-FR",{timeZone:"Europe/Paris"})}</p><p className="mt-1">Pour toute modification, contactez le support et fournissez un justificatif (Kbis, avis SIRENE, attestation d’assurance…).</p>{(()=>{const href=company?supportMailto(company):null;return href?<Button asChild size="sm" className="mt-3"><a href={href}>Contacter le support</a></Button>:null;})()}</div>}
    <fieldset disabled={locked} className="m-0 min-w-0 border-0 p-0">
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
      {step===1&&<>
        <div className="sm:col-span-2"><Label htmlFor="company-logo">Logo de l’entreprise</Label>
          <div className="mt-2 flex flex-wrap items-center gap-4">
            {values.logo_data?<img src={values.logo_data} alt="Logo de l’entreprise" className="h-16 max-w-[220px] rounded-md border border-border bg-white object-contain p-1"/>:<span className="text-sm text-muted-foreground">Aucun logo</span>}
            <input id="company-logo" type="file" accept="image/png,image/jpeg" className="text-sm" onChange={async e=>{const f=e.target.files?.[0];e.target.value="";if(!f)return;setError("");try{const data=await fileToLogoDataUrl(f);setSaved(false);setLogoChanged(true);setValues(v=>({...v,logo_data:data}));}catch(err){setError(err instanceof Error?err.message:"Logo illisible");}}}/>
            {values.logo_data&&<Button type="button" variant="outline" size="sm" onClick={()=>{setSaved(false);setLogoChanged(true);setValues(v=>({...v,logo_data:null}));}}>Retirer</Button>}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">PNG ou JPEG. Affiché en haut de vos devis, factures et avenants (n’oubliez pas d’enregistrer à la dernière étape).</p></div>
        {field("name","Nom commercial","text",true)}{field("siret","SIRET (14 chiffres, facultatif en attendant l’immatriculation)","text",false)}
        <div><Label htmlFor="legal-form">Statut juridique (obligatoire)</Label><select id="legal-form" required className="native-select mt-2" value={values.legal_form} onChange={e=>{const f=e.target.value;const opts=taxRegimesFor(f);setSaved(false);setValues(v=>({...v,legal_form:f,tax_regime:opts.some(o=>o.value===v.tax_regime)?v.tax_regime:opts.length===1?opts[0]!.value:""}));}}><option value="">Choisir mon statut…</option>{LEGAL_FORMS.map(f=><option key={f.value} value={f.value}>{f.value}</option>)}</select><p className="mt-2 text-xs text-muted-foreground">Détermine votre comptabilité : livre de comptes simplifié pour une micro-entreprise, comptabilité complète avec FEC pour une société.</p></div>{field("rcs","RCS / RM (ex. RM Orléans)")}
        <div key="trades" className="min-w-0"><Label htmlFor="trades">Domaine d'activité *</Label>
          <select id="trades" required className="native-select mt-2 w-full" value={String(values.trades)} onChange={e=>set("trades",e.target.value)}>
            <option value="">Choisissez votre domaine…</option>
            {TRADES.map(t=><option key={t.key} value={t.label}>{t.label}</option>)}
            <option value="Plusieurs domaines">Plusieurs domaines</option>
          </select>
          <p className="mt-2 text-xs text-muted-foreground">Le détail de vos activités se règle à l'étape suivante.</p></div>
        {field("email","Email professionnel","email",true)}{field("phone","Téléphone")}{field("address","Adresse de l'atelier")}
        {field("iban","IBAN professionnel")}{field("bic","BIC")}{field("bank_name","Banque")}
        {field("tva_number","N° TVA intracommunautaire",undefined,false,franchise?"Inutile tant que vous êtes en franchise en base.":undefined)}
      </>}
      {step===2&&<>
        {field("decennale_insurer","Assureur responsabilité civile professionnelle")}{field("decennale_policy","N° de contrat d'assurance RC pro")}
        {field("insurance_zone","Médiateur de la consommation",undefined,false,"Obligatoire pour vendre à des particuliers : son nom et ses coordonnées figurent sur vos bons de commande et CGV.")}{field("rc_pro_policy","N° police RC Pro")}
        
      </>}
      {step===3&&<>
        <div><Label htmlFor="tax-regime">Régime fiscal</Label><select id="tax-regime" required className="native-select mt-2" value={values.tax_regime} onChange={e=>set("tax_regime",e.target.value)}><option value="">Choisir…</option>{taxRegimesFor(values.legal_form).map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>{!values.legal_form&&<p className="mt-2 text-xs text-muted-foreground">Choisissez d’abord votre statut juridique (étape 1).</p>}</div>
        <div><Label htmlFor="tva-regime">Régime TVA</Label><select id="tva-regime" required className="native-select mt-2" value={values.tva_regime} onChange={e=>set("tva_regime",e.target.value)}><option value="">Choisir…</option><option value="franchise">Franchise en base — art. 293 B</option><option value="reel">Assujetti à la TVA (réel)</option></select>
          <p className="mt-2 text-xs text-muted-foreground">Vous pouvez changer à tout moment : l’app vous alerte à l’approche des seuils (page Fiscalité & charges). Les factures déjà émises gardent leur régime d’origine.</p></div>
        {values.tva_regime==="reel"&&<div><Label htmlFor="tva-periodicity">Périodicité de la déclaration de TVA</Label><select id="tva-periodicity" required className="native-select mt-2" value={values.tva_periodicity} onChange={e=>set("tva_periodicity",e.target.value)}><option value="">Choisir…</option>{PERIODICITIES.map(p=><option key={p.value} value={p.value}>{p.label}</option>)}</select><p className="mt-2 text-xs text-muted-foreground">Indiquée dans votre espace professionnel des impôts.</p></div>}
        {field("tva_regime_since","Régime TVA appliqué depuis le","date",false,"Date d’effet. Sert à dater le régime de chaque facture.")}
        {field("urssaf_rate","Taux URSSAF combiné (%)","number",true,"Taux global appelé par l’URSSAF (cotisations + versement libératoire éventuel). Repères 2026 hors ACRE : 21,2 % prestations de services commerciales (BIC), 12,3 % vente de marchandises ; +1,7 % si versement libératoire (services). Avec ACRE, le taux est réduit : confirmez-le avec votre comptable ou votre espace URSSAF.")}
        <label className="flex items-center gap-3"><Switch checked={values.acre} onCheckedChange={v=>set("acre",v)}/>Bénéficiaire ACRE (1re année)</label>
        <label className="flex items-center gap-3"><Switch checked={values.liberatory_tax} onCheckedChange={v=>set("liberatory_tax",v)}/>Option versement libératoire de l’IR</label>
        {values.liberatory_tax&&field("liberatory_rate","Taux du versement libératoire (%)","number")}
        {field("cfe_provision_rate","Provision CFE & taxes métier (%)","number",false,"Lissage sur le CA encaissé, pas un montant dû.")}
        {field("safety_cushion","Matelas de sécurité trésorerie (€)","number",true)}
        {field("bank_balance","Solde bancaire de départ (€)","number",false,"Utilisé tant qu’aucun compte n’est ouvert dans le Journal bancaire ; ensuite le solde se calcule tout seul depuis vos mouvements.")}
        <div><Label htmlFor="tva-rate">Taux TVA par défaut</Label><select id="tva-rate" className="native-select mt-2" value={values.tva_rate} onChange={e=>set("tva_rate",Number(e.target.value))}>{[0,5.5,10,20].map(n=><option key={n} value={n}>{n} %</option>)}</select></div>
      </>}
      {step===4&&<>
        
        {field("payment_delay_days","Délai de règlement (jours)","number",false,"30 jours par défaut, 60 jours maximum.")}
        
        {field("recovery_indemnity","Indemnité forfaitaire de recouvrement (€)","number",false,"40 € minimum (art. D. 441-5 C. com.).")}
        
        <div className="sm:col-span-2">{field("franchise_mention","Mention légale franchise en base",undefined,false,franchise?"Imprimée automatiquement sur vos devis et factures (régime actuel : franchise).":"Utilisée seulement si vous repassez en franchise.")}</div>
        
      </>}
    </div>
    </fieldset>
    {error&&<p role="alert" ref={feedbackRef} className="rounded-lg border-2 border-destructive bg-destructive/10 p-3 text-sm font-semibold text-destructive">{error}</p>}
    {saved&&<p role="status" ref={feedbackRef} className="flex items-center gap-2 rounded-lg border-2 border-primary bg-primary/10 p-3 text-sm font-semibold text-primary"><Check className="h-4 w-4 shrink-0"/>Paramètres enregistrés. Pour les figer, utilisez « Valider définitivement » ci-dessous.</p>}
    <div className="flex flex-wrap justify-between gap-3 [&>button:last-child]:ml-auto">{step>1?<Button type="button" variant="outline" onClick={()=>setStep(step-1)}><ArrowLeft/>Retour</Button>:<span/>}{locked&&step===4?(company?<LockedSaveButton company={company}/>:<span/>):<Button disabled={busy} type="submit">{step<4?"Continuer":busy?"Enregistrement…":company?"Enregistrer et verrouiller":"Enregistrer et choisir mon offre"}{step<4?<ArrowRight/>:company?<Lock/>:<Save/>}</Button>}</div>
    {step===4&&!locked&&company&&<p className="text-xs text-muted-foreground">Après confirmation, vos informations sont enregistrées puis verrouillées : toute modification passera par le support, sur justificatif.</p>}
    <AlertDialog open={confirmLock} onOpenChange={setConfirmLock}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Valider définitivement ces informations ?</AlertDialogTitle><AlertDialogDescription>Vos paramètres actuels seront enregistrés puis verrouillés. Ensuite, toute modification (SIRET, statut juridique, régime fiscal, assurances, mentions, IBAN…) passera par le support, sur présentation d’un justificatif. Vérifiez bien avant de continuer.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Revenir vérifier</AlertDialogCancel><AlertDialogAction onClick={()=>void validateForGood()}>Oui, valider définitivement</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </form>;
}
