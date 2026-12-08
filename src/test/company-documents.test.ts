// @vitest-environment node
import { describe, it, expect } from "vitest";
import { companyDocumentContent } from "@/lib/company-documents";
import type { Company, BusinessRow } from "@/types/btp";
const company = {id:"tenant-a",name:"Entreprise A",siret:"12345678901234",address:"12 rue A",email:"a@example.test",phone:"0100000000",tva_number:"FR-A",decennale_insurer:"Assureur A",decennale_policy:"POL-A",rc_pro_policy:"RC-A",qualibat_number:"Q-A",bank_name:"Banque A",iban:"IBAN-A",bic:"BIC-A"} as Company;
const row:BusinessRow={id:"doc-a",company_id:"tenant-a",name:"Chantier A",notes:"Travaux A"};
describe("Identité entreprise des documents",()=>{
  it.each(["Devis","Facture","Courrier LRAR","Panneau de chantier"])("injecte l’identité réelle dans %s",label=>{
    const result=companyDocumentContent(company,row,label);
    expect(result.header).toContain("Entreprise A");
    expect(result.footer).toContain("Banque : Banque A | IBAN : IBAN-A | BIC : BIC-A");
  });
  it("refuse un document d’une autre entreprise",()=>{
    expect(()=>companyDocumentContent(company,{...row,company_id:"tenant-b"},"Facture")).toThrow("autre entreprise");
  });
  it('refuse le destinataire appartenant à une autre entreprise', () => {
    expect(() => companyDocumentContent(company, { ...row, client_id: 'client' }, 'Facture', { id: 'client', company_id: 'tenant-b', name: 'Client' })).toThrow('autre entreprise');
  });
  it('calcule la TVA avant la retenue sur les lignes de situation', () => {
    const result = companyDocumentContent(company, { ...row, retention_rate: 5, lines: [{ name: 'Travaux', quantity: 1, unitPrice: 100, progress: 100, previousProgress: 0, vatRate: 20 }] }, 'Facture');
    expect(result.body).toContain('TVA : 20.00 EUR | TTC brut : 120.00 EUR');
    expect(result.body).toContain('Net a regler TTC : 114.00 EUR');
  });
  const lines = [{ name: 'Travaux', quantity: 1, unitPrice: 100, progress: 100, previousProgress: 0, vatRate: 20 }];
  it('en franchise : mention 293 B, aucune TVA, pas de n° de TVA', () => {
    const c = { ...company, tva_regime: 'franchise', franchise_mention: 'TVA non applicable, art. 293 B du CGI' } as Company;
    const f = companyDocumentContent(c, { ...row, lines }, 'Facture');
    expect(f.body.join('\n')).toContain('Mention TVA : TVA non applicable, art. 293 B du CGI');
    expect(f.body.join('\n')).not.toContain('TTC brut');
    expect(f.header.join('\n')).not.toContain('TVA intracommunautaire');
    expect(companyDocumentContent(c, { ...row, lines }, 'Devis').body).toContain('TVA non applicable, art. 293 B du CGI');
  });
  it('assujetti : TVA détaillée et n° de TVA', () => {
    const c = { ...company, tva_regime: 'reel' } as Company;
    const f = companyDocumentContent(c, { ...row, lines }, 'Facture');
    expect(f.body).toContain('TVA : 20.00 EUR | TTC brut : 120.00 EUR');
    expect(f.header).toContain('TVA intracommunautaire : FR-A');
  });
  it('une facture émise en franchise garde son régime après passage à la TVA', () => {
    const c = { ...company, tva_regime: 'reel' } as Company;
    const f = companyDocumentContent(c, { ...row, lines, tax_mention: 'TVA non applicable, art. 293 B du CGI' }, 'Facture');
    expect(f.body.join('\n')).not.toContain('TTC brut');
  });
});
