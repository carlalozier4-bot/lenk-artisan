import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DEFAULT_AUTO_SETTINGS, isAutoTable, type AutoRow, type AutoTable } from "./auto";
import { friendlyAutoError, persistAuto, readAutoSettings, type AutoDb } from "./auto-persist";

const db = (context: { supabase: unknown }) => context.supabase as AutoDb;
const tableSchema = z.custom<AutoTable>(isAutoTable, "Module inconnu");

const ORDER: Record<AutoTable, [string, boolean]> = {
  auto_vehicles: ["entry_date", false],
  auto_costs: ["done_on", false],
  auto_sales: ["sold_on", false],
  auto_parties: ["name", true],
  auto_siv: ["due_on", true],
  auto_warranties: ["ends_on", true],
  auto_consignments: ["signed_on", false],
  auto_test_drives: ["driven_on", false],
  auto_listings: ["created_at", false],
  auto_leads: ["created_at", false],
  auto_fleet: ["plate", true],
  auto_mandates: ["signed_on", false],
  auto_customer_vehicles: ["plate", true],
  auto_garage_cars: ["plate", true],
  auto_waste: ["stored_on", false],
  auto_loans: ["out_on", false],
  auto_rentals: ["starts_on", false],
  auto_partners: ["name", true],
};

export const listAuto = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ table: tableSchema, companyId: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const [col, asc] = ORDER[data.table];
    const { data: rows, error } = await db(context)
      .from(data.table)
      .select("*")
      .eq("company_id", data.companyId)
      .order(col, { ascending: asc, nullsFirst: false })
      .order("created_at", { ascending: false });
    if (error) throw new Error(friendlyAutoError(error));
    return (rows ?? []) as AutoRow[];
  });

export const saveAuto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        table: tableSchema,
        companyId: z.string().uuid(),
        id: z.string().uuid().optional(),
        values: z.record(z.string(), z.unknown()),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) =>
    persistAuto(db(context), data.companyId, data.table, data.id, data.values),
  );

export const deleteAuto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ table: tableSchema, companyId: z.string().uuid(), id: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    if (data.table === "auto_sales") {
      const { data: sale } = await s
        .from("auto_sales")
        .select("invoice_id")
        .eq("company_id", data.companyId)
        .eq("id", data.id)
        .maybeSingle();
      if (sale?.invoice_id)
        throw new Error(
          "Une facture a été émise pour cette vente : faites un avoir plutôt que de la supprimer.",
        );
    }
    const { error } = await s
      .from(data.table)
      .delete()
      .eq("company_id", data.companyId)
      .eq("id", data.id);
    if (error) throw new Error(friendlyAutoError(error));
    return { ok: true };
  });

export const getAutoSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => readAutoSettings(db(context), data.companyId));

const settingsSchema = z.object({
  companyId: z.string().uuid(),
  trade_name: z.string().max(200),
  police_receipt: z.string().max(200),
  showroom_address: z.string().max(300),
  siv_fee: z.number().min(0).max(10000),
  vat_on_margin: z.boolean(),
  urssaf_rate: z.number().min(0).max(1),
  cfp_rate: z.number().min(0).max(1),
  stock_alert_days: z.number().int().min(1).max(720),
  rotation_target_days: z.number().int().min(1).max(720),
  cash_limit: z.number().min(0).max(100000),
  quote_validity_days: z.number().int().min(1).max(120),
  legal_mention: z.string().max(500),
  rate_mech_t1: z.number().min(0).max(1000),
  rate_mech_t2: z.number().min(0).max(1000),
  rate_mech_t3: z.number().min(0).max(1000),
  rate_body: z.number().min(0).max(1000),
  rate_paint: z.number().min(0).max(1000),
  paint_ingredients_rate: z.number().min(0).max(1000),
  garage_vat_rate: z.number().min(0).max(1),
  appointment_minutes: z.number().int().min(10).max(600),
  opening_hours: z.string().max(200),
  reminder_email: z.boolean(),
  reminder_sms: z.boolean(),
});

export const saveAutoSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => settingsSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { companyId, ...values } = data;
    const { error } = await db(context)
      .from("auto_settings")
      .upsert(
        { company_id: companyId, ...DEFAULT_AUTO_SETTINGS, ...values },
        { onConflict: "company_id" },
      );
    if (error) throw new Error(friendlyAutoError(error));
    return readAutoSettings(db(context), companyId);
  });
