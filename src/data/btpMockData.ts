import { CHANTIERS, CLIENTS, FACTURES } from "./mock";
export const BTP_DEMO = { company: { name: "LENK BTP Artisanal & Rénovation", siret: "Exemple fictif", bank_balance: 49091.19 }, projects: CHANTIERS, clients: CLIENTS, invoices: FACTURES };
export function dataMode(isDemo: boolean) { return isDemo ? "demo" : "real"; }