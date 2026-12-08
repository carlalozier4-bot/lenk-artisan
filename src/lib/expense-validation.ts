/** Lectures IA des justificatifs : forme attendue et contrôle des montants. */
import { z } from "zod";
import { OPERATING_CATEGORIES } from "./operating-invoices";

/** Types de produits des « Achats & stocks » (identiques aux onglets de la page). */
export const STOCK_TRADES = [
  "Gros œuvre", "Charpente & couverture", "Menuiserie", "Quincaillerie", "Plâtrerie & cloisons", "Étanchéité & façade",
  "VRD & terrassement", "Thermique", "Électricité", "Plomberie", "Chauffage & climatisation", "Serrurerie & métallerie", "Finitions", "Outillage & EPI", "Autre",
] as const;
export type StockTrade = (typeof STOCK_TRADES)[number];
/** Où va le justificatif : stock (matériaux), facture de location à classer, facture de fonctionnement, ou simple dépense. */
export const EXPENSE_KINDS = ["materiel", "location", "fonctionnement", "autre"] as const;
export type ExpenseKind = (typeof EXPENSE_KINDS)[number];
export const KIND_LABELS: Record<ExpenseKind, string> = {
  materiel: "Fournitures et petit matériel de l’agence",
  location: "Location (véhicule, matériel)",
  fonctionnement: "Facture de fonctionnement → Factures & retenues",
  autre: "Autre dépense → Dépenses",
};

export const stockLineSchema = z.object({
  designation: z.string().trim().min(1).max(200),
  quantity: z.number().nonnegative().max(1_000_000),
  unit: z.string().trim().max(20).default(""),
  unitPriceHt: z.number().nonnegative().max(10_000_000).default(0),
  trade: z.enum(STOCK_TRADES).default("Autre"),
  reference: z.string().trim().max(80).default(""),
});
export type StockLine = z.infer<typeof stockLineSchema>;

export const extractedExpenseSchema = z.object({
  supplier: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  ht: z.number().nonnegative(),
  vat: z.number().nonnegative(),
  ttc: z.number().nonnegative(),
  category: z.string(),
  projectId: z.string().uuid().nullable(),
  kind: z.enum(EXPENSE_KINDS).default("autre"),
  invoiceNumber: z.string().max(60).default(""),
  operatingCategory: z.enum(OPERATING_CATEGORIES).default("Autre"),
  lines: z.array(stockLineSchema).max(80).default([]),
});
export function validateExpenseTotals(ht: number, vat: number, ttc: number) {
  if (![ht, vat, ttc].every(Number.isFinite) || Math.min(ht, vat, ttc) < 0 || Math.abs(ht + vat - ttc) > 0.02) throw new Error("Les montants HT + TVA ne correspondent pas au TTC");
}
/** Lignes qui entrent réellement en stock : une quantité positive est indispensable (transport, consigne, remises : jamais en stock). */
export const stockableLines = (lines: StockLine[]) => lines.filter((l) => l.quantity > 0);
