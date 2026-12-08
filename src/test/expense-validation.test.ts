import { describe,it,expect } from "vitest";
import {validateExpenseTotals} from "@/lib/expense-validation";
describe("Vérification des dépenses extraites",()=>{
 it("accepte 100 HT et 20 TVA pour 120 TTC",()=>expect(()=>validateExpenseTotals(100,20,120)).not.toThrow());
 it("refuse un TTC incohérent avant enregistrement",()=>expect(()=>validateExpenseTotals(100,20,130)).toThrow());
});