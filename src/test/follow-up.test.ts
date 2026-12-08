import {describe,it,expect} from 'vitest';
import {reminderStage,remainingDue,fiscalMonth,estimateCost,renderReminder,latePenalties,clientOutstanding} from '@/lib/follow-up';
const invoice={id:'i',company_id:'a',name:'Facture',status:'Émise',issue_date:'2026-11-01',due_date:'2026-11-20',payable_ttc:1200,total_ht:1000};
describe('Relances et fiscalité',()=>{
 it('estime 12 % sur 1000 € pendant 30 jours et ajoute 40 € pour un professionnel',()=>expect(latePenalties(1000,'2026-10-01','2026-10-31',12,'professionnel')).toEqual({days:30,penalties:9.86,fee:40}));
 it.each(['particulier','public'])('ne facture pas automatiquement 40 € au client %s',type=>expect(latePenalties(1000,'2026-10-01','2026-10-31',12,type)).toEqual({days:0,penalties:0,fee:0}));
 it('ne compte aucun retard à la date d’échéance',()=>expect(latePenalties(1000,'2026-10-01','2026-10-01',12,'professionnel')).toEqual({days:0,penalties:0,fee:0}));
 it('écarte une date impossible',()=>expect(latePenalties(1000,'2026-02-30','2026-10-01',12,'professionnel')).toEqual({days:0,penalties:0,fee:0}));
 it('calcule 1000 € d’encours avec acompte et exclut brouillons, autre client et autre entreprise',()=>expect(clientOutstanding('a','c',[{...invoice,client_id:'c'},{...invoice,id:'draft',client_id:'c',status:'Brouillon'},{...invoice,id:'other',client_id:'other'},{...invoice,id:'foreign',client_id:'c',company_id:'b'}],[{company_id:'a',invoice_id:'i',amount_ttc:200,amount_ht:166.67,received_on:'2026-11-01'}])).toBe(1000));
 it('intègre le chantier et le solde sans interpréter les valeurs comme des modèles',()=>expect(renderReminder('{client} · {chantier} · {montant}',{client:'{montant}',chantier:'Rénovation',montant:'1 000 €'})).toBe('{montant} · Rénovation · 1 000 €'));
 for(const [date,offset] of [['2026-11-17',-3],['2026-11-20',0],['2026-11-27',7],['2026-12-05',15]] as const)it(`prépare la relance ${offset}`,()=>expect(reminderStage('2026-11-20',date)).toBe(offset));
 it('ne crée pas une étape hors des quatre dates',()=>expect(reminderStage('2026-11-20','2026-11-21')).toBeNull());
 it('ignore les dates invalides sans bloquer les échéances',()=>expect(reminderStage('2026-99-99','2026-11-21')).toBeNull());
 it('déduit les avoirs rattachés et ignore les avoirs eux-mêmes',()=>{const all=[{...invoice,id:'i'},{...invoice,id:'c',kind:'Avoir',payable_ttc:-50,credit_for_invoice_id:'i'}] as never[];expect(remainingDue(all[0]!,[],all)).toBe(Number(invoice['payable_ttc'])-50);expect(remainingDue(all[1]!,[],all)).toBe(0);});
 it('exclut une facture payée',()=>expect(remainingDue({...invoice,status:'Payée'},[])).toBe(0));
 it('exclut une facture annulée',()=>expect(remainingDue({...invoice,status:'Annulée'},[])).toBe(0));
 it('déduit uniquement les encaissements de cette entreprise',()=>expect(remainingDue(invoice,[{invoice_id:'i',company_id:'a',amount_ttc:200,amount_ht:166.67,received_on:'2026-11-01'},{invoice_id:'i',company_id:'b',amount_ttc:900,amount_ht:750,received_on:'2026-11-01'}])).toBe(1000));
 it('sépare la facturation des encaissements et applique un taux en pourcentage',()=>{
 const result=fiscalMonth('a','2026-11',[{invoice_id:'i',company_id:'a',amount_ht:500,amount_ttc:600,received_on:'2026-11-30'},{invoice_id:'i',company_id:'a',amount_ht:100,amount_ttc:120,received_on:'2026-12-01'}],[invoice],[{id:'e',company_id:'a',name:'Matériaux',spent_on:'2026-11-01',amount_ht:100}],12.7);
 expect(result).toEqual({billedHT:1000,collectedHT:500,costs:100,contributions:63.5,net:336.5});
 });
 it('calcule matériaux et temps MO sans remplacer le prix de vente',()=>expect(estimateCost({name:'Mur',quantity:2,unitPrice:200,progress:100,previousProgress:0,vatRate:20,materialCost:30,labourHours:3,labourRate:25})).toBe(210));
});