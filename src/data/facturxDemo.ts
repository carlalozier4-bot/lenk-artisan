import { FACTURES, ENTREPRISE } from "./mock";
import type { Company, BusinessRow } from "@/types/btp";

// Intentionally incomplete: never invent missing certification data for the demo.
export const facturxDemoCompany = { id: "demo", name: ENTREPRISE.nom, siret: ENTREPRISE.siret, address: "", tva_regime: "reel" } as Company;
export const facturxDemoClients: BusinessRow[] = FACTURES.map(f => ({ id: f.code, company_id: "demo", name: f.client, address: "" }));
export const facturxDemoInvoices: BusinessRow[] = FACTURES.map(f => ({ id: f.n, company_id: "demo", name: f.type, number: f.n, client_id: f.code, issue_date: f.date, total_ht: f.ht, tva_rate: f.tva * 100, lines: [] }));