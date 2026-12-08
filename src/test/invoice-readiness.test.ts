import {describe,it,expect} from "vitest";
import {invoiceMissingFields} from "@/lib/invoice-readiness";
import type {Company,BusinessRow} from "@/types/btp";
describe("Préparation de factures",()=>{
 it("signale un SIRET émetteur absent",()=>{const c={id:'a',name:'A',address:'Adresse',siret:''} as Company;const r={id:'f',company_id:'a',name:'F'} as BusinessRow;expect(invoiceMissingFields(c,r,undefined)).toContain('SIRET émetteur');});
 it("refuse un client provenant d’une autre entreprise",()=>{const c={id:'a',name:'A',address:'Adresse',siret:'12345678901234'} as Company;const r={id:'f',company_id:'a',name:'F'} as BusinessRow;expect(invoiceMissingFields(c,r,{id:'c',company_id:'b',name:'B'})).toContain('Client rattaché');});
});