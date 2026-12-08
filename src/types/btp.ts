import type { Tables, Json } from "@/integrations/supabase/types";
export type Company = Tables<"companies">;
export type ProjectBTP = Tables<"projects">;
export type QuoteBTP = Tables<"quotes">;
export type SituationInvoiceBTP = Tables<"invoices">;
export type TimesheetEntry = Tables<"timesheets">;
export type SiteLogEntry = Tables<"site_logs">;
export type BillingLot = { name: string; quantity: number; unitPrice: number; progress: number; previousProgress: number; vatRate: number; previousBilledHT?: number | undefined; labourHours?: number | undefined; labourRate?: number | undefined; materialCost?: number | undefined; unit?: string | undefined; steps?: string[] | undefined };
export type BusinessRow = { id: string; company_id: string; name: string; status?: string; category?: string; quantity?: number; amount_ht?: number; total_ht?: number; notes?: string; details?: Json; created_at?: string; [key: string]: Json | undefined };