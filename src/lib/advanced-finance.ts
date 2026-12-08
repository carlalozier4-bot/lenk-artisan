import { money } from '@/utils/btpCalculations';
export type MatchLike={id?:string;amount_ttc:number;corrects_id?:string|null};
/** Rapprochements réellement en vigueur : ni corrigés, ni lignes de correction elles-mêmes. */
export function effectiveMatches<T extends MatchLike>(matches: T[]): T[] {
  const corrected=new Set(matches.map(m=>m.corrects_id).filter((v):v is string=>Boolean(v)));
  return matches.filter(m=>!m.corrects_id&&!(m.id&&corrected.has(m.id)));
}
/** Solde bancaire à une date : solde initial des comptes + mouvements passés à cette date. */
export function bankBalanceOn(accounts:{id:string;opening_balance:number;opening_date?:string|null}[],transactions:{account_id:string;booked_on:string;amount_ttc:number}[],day:string,accountId=''){
  const list=accounts.filter(a=>!accountId||a.id===accountId);
  const ids=new Set(list.map(a=>a.id));
  return money(list.reduce((s,a)=>s+Number(a.opening_balance),0)+transactions.filter(t=>ids.has(t.account_id)&&t.booked_on<=day).reduce((s,t)=>s+Number(t.amount_ttc),0));
}
export function bankRemaining(amount: number, matches: MatchLike[]) {
  return money(Math.abs(amount)-effectiveMatches(matches).reduce((s,m)=>s+Number(m.amount_ttc),0));
}
export function parseBankCSV(text: string) {
  const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  if(lines.shift()?.trim()!=='date;libelle;montant;reference')throw new Error('Colonnes attendues : date;libelle;montant;reference');
  if(lines.length>500)throw new Error('500 mouvements maximum par import');
  return lines.filter(Boolean).map((line,i)=>{
    const [date,label,raw,key]=line.split(';'); const amount=Number(raw?.replace(',','.'));
    if(!date||!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date).toISOString().slice(0,10)!==date||!label?.trim()||!key?.trim()||!Number.isFinite(amount)||amount===0)throw new Error(`Ligne ${i+2} invalide`);
    return {booked_on:date,label:label.trim(),amount_ttc:money(amount),external_key:key.trim()};
  });
}
export function allowanceAmount(rate:{meal:number;transport:number;travel:number},meal:boolean,transport:boolean,travel:boolean){
  return money((meal?rate.meal:0)+(transport?rate.transport:0)+(travel?rate.travel:0));
}
/** Solde bancaire de référence de l'application : le journal bancaire s'il existe (solde d'ouverture + mouvements jusqu'à aujourd'hui),
 *  sinon le solde saisi à la main dans les paramètres. */
export function resolveBankBalance(accounts:{id:string;opening_balance:number|string}[],transactions:{account_id:string;booked_on:string;amount_ttc:number|string}[],manual:number,today:string):{balance:number;source:'journal'|'manual'}{
  if(!accounts.length)return{balance:Number(manual)||0,source:'manual'};
  return{balance:bankBalanceOn(accounts.map(a=>({id:a.id,opening_balance:Number(a.opening_balance)})),transactions.map(t=>({account_id:t.account_id,booked_on:t.booked_on,amount_ttc:Number(t.amount_ttc)})),today),source:'journal'};
}
