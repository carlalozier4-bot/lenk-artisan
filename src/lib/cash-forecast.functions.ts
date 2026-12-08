import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const companyInput = z.object({ companyId: z.string().uuid() });

export const listRecurringCharges = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => companyInput.parse(v))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("recurring_charges").select("*").eq("company_id", data.companyId).order("created_at");
    if (error) throw new Error("Charges fixes inaccessibles");
    return rows;
  });

export const saveRecurringCharge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    companyInput.extend({
      id: z.string().uuid().optional(),
      label: z.string().trim().min(1).max(120),
      monthlyAmount: z.number().min(0).max(10_000_000),
      active: z.boolean().default(true),
    }).parse(v))
  .handler(async ({ data, context }) => {
    const values = { company_id: data.companyId, label: data.label, monthly_amount: data.monthlyAmount, active: data.active };
    const result = data.id
      ? await context.supabase.from("recurring_charges").update(values).eq("id", data.id).eq("company_id", data.companyId).select().single()
      : await context.supabase.from("recurring_charges").insert(values).select().single();
    if (result.error) throw new Error("Charge fixe non enregistrée");
    return result.data;
  });

export const deleteRecurringCharge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => companyInput.extend({ id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("recurring_charges").delete().eq("id", data.id).eq("company_id", data.companyId);
    if (error) throw new Error("Charge fixe non supprimée");
    return { ok: true };
  });

export const saveVariableOutflows = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    companyInput.extend({ d30: z.number().min(0), d60: z.number().min(0), d90: z.number().min(0) }).parse(v))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("companies")
      .update({ variable_outflow_30: data.d30, variable_outflow_60: data.d60, variable_outflow_90: data.d90 })
      .eq("id", data.companyId);
    if (error) throw new Error("Sorties variables non enregistrées");
    return { ok: true };
  });
