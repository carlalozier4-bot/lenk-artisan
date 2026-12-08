import type {Company,BusinessRow} from "@/types/btp";
export function invoiceMissingFields(company:Company,invoice:BusinessRow,client:BusinessRow|undefined){
 const missing:string[]=[];
 if(!/^\d{14}$/.test(company.siret.replace(/\s/g,'')))missing.push('SIRET émetteur');
 if(!company.name||!company.address)missing.push('Identité et adresse émetteur');
 if(!client||client.company_id!==company.id)missing.push('Client rattaché');
 else{if(!client.name||!client['address'])missing.push('Identité et adresse client');if(!/^\d{14}$/.test(String(client['siret']??'').replace(/\s/g,'')))missing.push('SIRET client professionnel (si applicable)');}
 if(!invoice['number'])missing.push('Numéro facture');
 if(!invoice['due_date'])missing.push('Échéance');
 if(!invoice['tax_mention'])missing.push('Mention TVA / autoliquidation');
 return missing;
}