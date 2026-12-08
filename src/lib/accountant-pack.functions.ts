import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireOwner } from "./team.server";

export type PackCompany = { name: string; siret: string; address: string; legalForm: string; rcs: string; tvaNumber: string; tvaRegime: string; taxRegime: string; bankName: string };
export type PackInvoice = { number: string; name: string; kind: string; status: string; client: string; issueDate: string | null; dueDate: string | null; totalHt: number; vat: number; totalTtc: number; creditFor: string | null };
export type PackExpense = { name: string; category: string; supplier: string; spentOn: string; amountHt: number; tvaRate: number; amountTtc: number; hasDocument: boolean };

/** Données comptables de l'année pour le dossier de l'expert-comptable (factures émises, dépenses, identité de l'entreprise). Réservé au propriétaire. */
export const getAccountantData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), year: z.number().int().min(2000).max(2100) }).parse(v))
  .handler(async ({ data, context }) => {
    await requireOwner(context.supabase as unknown as SupabaseClient, context.userId, data.companyId);
    const db = context.supabase as unknown as SupabaseClient;
    const from = `${data.year}-01-01`, to = `${data.year}-12-31`;
    const [co, inv, exp, cl] = await Promise.all([
      db.from("companies").select("name,siret,address,legal_form,rcs,tva_number,tva_regime,tax_regime,bank_name").eq("id", data.companyId).single(),
      db.from("invoices").select("number,name,kind,status,client_id,issue_date,due_date,total_ht,vat_amount,total_ttc,credit_for_invoice_id").eq("company_id", data.companyId).gte("issue_date", from).lte("issue_date", to).order("issue_date").limit(5000),
      db.from("expenses").select("name,category,supplier,spent_on,amount_ht,tva_rate,document_path").eq("company_id", data.companyId).gte("spent_on", from).lte("spent_on", to).order("spent_on").limit(5000),
      db.from("clients").select("id,name").eq("company_id", data.companyId).limit(5000),
    ]);
    if (co.error || inv.error || exp.error || cl.error) throw new Error("Données du dossier indisponibles, réessayez.");
    const c = co.data as Record<string, string | null>;
    const clients = new Map(((cl.data ?? []) as { id: string; name: string }[]).map((x) => [x.id, x.name]));
    const num = (v: unknown) => Number(v ?? 0);
    const invoices: PackInvoice[] = ((inv.data ?? []) as Record<string, unknown>[]).map((r) => ({ number: String(r["number"] ?? ""), name: String(r["name"] ?? ""), kind: String(r["kind"] ?? ""), status: String(r["status"] ?? ""), client: clients.get(String(r["client_id"] ?? "")) ?? "", issueDate: (r["issue_date"] as string | null) ?? null, dueDate: (r["due_date"] as string | null) ?? null, totalHt: num(r["total_ht"]), vat: num(r["vat_amount"]), totalTtc: num(r["total_ttc"]), creditFor: (r["credit_for_invoice_id"] as string | null) ?? null }));
    const expenses: PackExpense[] = ((exp.data ?? []) as Record<string, unknown>[]).map((r) => { const ht = num(r["amount_ht"]), rate = num(r["tva_rate"]); return { name: String(r["name"] ?? ""), category: String(r["category"] ?? ""), supplier: String(r["supplier"] ?? ""), spentOn: String(r["spent_on"] ?? ""), amountHt: ht, tvaRate: rate, amountTtc: Math.round(ht * (1 + rate / 100) * 100) / 100, hasDocument: Boolean(r["document_path"]) }; });
    const company: PackCompany = { name: c["name"] ?? "", siret: c["siret"] ?? "", address: c["address"] ?? "", legalForm: c["legal_form"] ?? "", rcs: c["rcs"] ?? "", tvaNumber: c["tva_number"] ?? "", tvaRegime: c["tva_regime"] ?? "", taxRegime: c["tax_regime"] ?? "", bankName: c["bank_name"] ?? "" };
    return { company, invoices, expenses };
  });
