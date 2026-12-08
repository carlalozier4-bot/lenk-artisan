import {describe,it,expect} from 'vitest';
import {bankRemaining,parseBankCSV,allowanceAmount} from '@/lib/advanced-finance';
describe('Journal et indemnités',()=>{
 it('déduit deux rapprochements de 300 et 200 sur un crédit de 1000',()=>expect(bankRemaining(1000,[{amount_ttc:300},{amount_ttc:200}])).toBe(500));
 it('calcule le reste sur un débit sans inverser son signe',()=>expect(bankRemaining(-120,[{amount_ttc:20}])).toBe(100));
 it('importe un débit et conserve la référence bancaire',()=>expect(parseBankCSV('date;libelle;montant;reference\n2026-11-01;Négoce;-120,50;REF1')).toEqual([{booked_on:'2026-11-01',label:'Négoce',amount_ttc:-120.5,external_key:'REF1'}]));
 it('refuse une date impossible',()=>expect(()=>parseBankCSV('date;libelle;montant;reference\n2026-02-30;Négoce;-120;REF1')).toThrow());
 it('additionne uniquement les indemnités sélectionnées dans le barème saisi',()=>expect(allowanceAmount({meal:12,transport:8,travel:5},true,false,true)).toBe(17));
});import {effectiveMatches,bankBalanceOn} from '@/lib/advanced-finance';
describe('rapprochement correctif',()=>{
 it('ignore un rapprochement corrigé et sa ligne de correction',()=>{
  const m=[{id:'a',amount_ttc:100},{id:'c',amount_ttc:100,corrects_id:'a'},{id:'b',amount_ttc:40}];
  expect(effectiveMatches(m).map(x=>x.id)).toEqual(['b']);
  expect(bankRemaining(-120,m)).toBe(80);
 });
 it('calcule le solde bancaire du jour sans les mouvements futurs',()=>{
  const acc=[{id:'1',opening_balance:1000}];
  const tx=[{account_id:'1',booked_on:'2026-11-10',amount_ttc:-200},{account_id:'1',booked_on:'2026-11-20',amount_ttc:500}];
  expect(bankBalanceOn(acc,tx,'2026-11-15')).toBe(800);
 });
});

import { resolveBankBalance } from "@/lib/advanced-finance";
describe("solde bancaire de référence", () => {
  it("sans compte bancaire : le solde manuel", () => { expect(resolveBankBalance([], [], 1234.5, "2026-11-16")).toEqual({ balance: 1234.5, source: "manual" }); });
  it("avec compte : ouverture + mouvements jusqu'à aujourd'hui, ignore le futur et le solde manuel", () => {
    const r = resolveBankBalance([{ id: "a", opening_balance: "1000" }, { id: "b", opening_balance: 500 }], [{ account_id: "a", booked_on: "2026-11-10", amount_ttc: "-200.50" }, { account_id: "b", booked_on: "2026-11-16", amount_ttc: 300 }, { account_id: "a", booked_on: "2026-11-20", amount_ttc: 9999 }], 42, "2026-11-16");
    expect(r).toEqual({ balance: 1599.5, source: "journal" });
  });
});
