import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  ART_ORDER,
  DEFAULT_ART_SETTINGS,
  isArtTable,
  isArtView,
  type ArtRow,
  type ArtTable,
  type ArtView,
} from "./artisan";
import { friendlyArtError, persistArt, readArtSettings, type ArtDb } from "./artisan-persist";

const db = (context: { supabase: unknown }) => context.supabase as ArtDb;
const tableSchema = z.custom<ArtTable>(isArtTable, "Module inconnu");
const viewSchema = z.custom<ArtView>(isArtView, "Vue inconnue");
const company = z.object({ companyId: z.string().uuid() });

export const listArt = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => company.extend({ table: tableSchema }).parse(v))
  .handler(async ({ data, context }) => {
    const [col, asc] = ART_ORDER[data.table];
    const { data: rows, error } = await db(context)
      .from(data.table)
      .select("*")
      .eq("company_id", data.companyId)
      .order(col, { ascending: asc, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) throw new Error(friendlyArtError(error));
    return (rows ?? []) as ArtRow[];
  });

/** Lecture des vues calculées par la base (stock, coût, marges, livre des recettes, mois par mois). */
export const listArtView = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => company.extend({ view: viewSchema }).parse(v))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await db(context)
      .from(data.view)
      .select("*")
      .eq("company_id", data.companyId)
      .limit(5000);
    if (error) throw new Error(friendlyArtError(error));
    return ((rows ?? []) as Record<string, unknown>[]).map((r, i) => ({
      id: String(r["id"] ?? r["invoice_number"] ?? r["month"] ?? i),
      ...r,
    })) as ArtRow[];
  });

export const saveArt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    company
      .extend({
        table: tableSchema,
        id: z.string().uuid().optional(),
        values: z.record(z.string(), z.unknown()),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const row = await persistArt(db(context), data.companyId, data.table, data.id, data.values);
    // Envoi automatique de la facture dès qu'une commande passe en « Payé » (réglage « Envoi automatique »).
    let mailed: string | null = null;
    if (data.table === "art_orders" && row.invoice_number && !row.invoice_sent_on) {
      const settings = await readArtSettings(db(context), data.companyId);
      if (settings.auto_invoice) {
        try {
          const { sendArtInvoice } = await import("./artisan-mail.server");
          const r = await sendArtInvoice(db(context), data.companyId, row.id);
          mailed = `Facture ${r.invoice} envoyée à ${r.email}.`;
        } catch (e) {
          mailed = `Facture non envoyée : ${e instanceof Error ? e.message : "erreur"}`;
        }
      }
    }
    return { ...row, _mailed: mailed } as ArtRow;
  });

export const deleteArt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    company.extend({ table: tableSchema, id: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const { error } = await db(context)
      .from(data.table)
      .delete()
      .eq("company_id", data.companyId)
      .eq("id", data.id);
    if (error) throw new Error(friendlyArtError(error));
    return { ok: true };
  });

export const getArtSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => company.parse(v))
  .handler(async ({ data, context }) => readArtSettings(db(context), data.companyId));

const rate = z.number().min(0).max(1);
const settingsSchema = company.extend({
  trade_name: z.string().max(200),
  tagline: z.string().max(200),
  sales_start_on: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  start_budget: z.number().min(0).max(10_000_000),
  monthly_net_goal: z.number().min(0).max(10_000_000),
  urssaf_rate: rate,
  acre: z.boolean(),
  acre_rate: rate,
  cfp_rate: rate,
  cma_rate: rate,
  vl: z.boolean(),
  vl_rate: rate,
  micro_ceiling: z.number().min(0).max(10_000_000),
  vat_mention: z.string().max(300),
  shipping_cost: z.number().min(0).max(10_000),
  stock_alert: z.number().min(0).max(10_000),
  opening_balance: z.number().min(-10_000_000).max(10_000_000).nullable(),
  opening_balance_on: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  auto_invoice: z.boolean(),
  morning_summary: z.boolean(),
  notify_email: z.string().max(200),
  payment_provider: z.string().max(100),
  public_slug: z
    .string()
    .regex(/^[a-z0-9-]{3,60}$/, "Identifiant : 3 à 60 minuscules, chiffres ou tirets")
    .nullable(),
  public_enabled: z.boolean(),
  invoice_footer: z.string().max(500),
  maker_name: z.string().max(200),
  maker_address: z.string().max(300),
  candle_instructions: z.string().max(1000),
  melt_instructions: z.string().max(1000),
});

export const saveArtSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => settingsSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { companyId, ...values } = data;
    const { error } = await db(context)
      .from("art_settings")
      .upsert(
        { company_id: companyId, ...DEFAULT_ART_SETTINGS, ...values },
        { onConflict: "company_id" },
      );
    if (error) throw new Error(friendlyArtError(error));
    return readArtSettings(db(context), companyId);
  });

/** Envoie (ou renvoie) la facture d'une commande payée à la cliente. */
export const sendArtInvoiceFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => company.extend({ orderId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const { sendArtInvoice } = await import("./artisan-mail.server");
    return sendArtInvoice(db(context), data.companyId, data.orderId);
  });

/** M'envoyer le résumé maintenant. */
export const sendArtSummaryNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => company.parse(v))
  .handler(async ({ data, context }) => {
    const { sendArtMorningSummary } = await import("./artisan-mail.server");
    if (!(await sendArtMorningSummary(db(context), data.companyId)))
      throw new Error("Aucune adresse où envoyer le résumé : indiquez-la dans Paramètres.");
    return { ok: true };
  });

/**
 * Transforme une précommande en commande : retrouve la cliente par son e-mail (ou la crée),
 * crée la commande au prix du catalogue et relie les deux (reprend nouvellePrecommande du script).
 */
export const convertReservation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => company.extend({ reservationId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const s = db(context);
    const { data: r, error } = await s
      .from("art_reservations")
      .select("*")
      .eq("company_id", data.companyId)
      .eq("id", data.reservationId)
      .single();
    if (error || !r) throw new Error("Réservation introuvable.");
    if (r.kind !== "Précommande")
      throw new Error("Une inscription en liste d'attente ne devient pas une commande.");
    if (r.order_id) throw new Error("Cette précommande a déjà sa commande.");
    if (r.status === "Annulée") throw new Error("Cette précommande est annulée.");
    const email = String(r.email ?? "").toLowerCase();
    const found = await s
      .from("art_customers")
      .select("id")
      .eq("company_id", data.companyId)
      .eq("email", email)
      .maybeSingle();
    let customerId = found.data?.id as string | undefined;
    if (!customerId) {
      const created = await s
        .from("art_customers")
        .insert({
          company_id: data.companyId,
          first_name: r.first_name,
          last_name: r.last_name,
          email,
          phone: r.phone,
          address: r.address,
          city: r.city,
          channel: r.source === "Formulaire" ? "Formulaire" : "Site",
          notes: "Arrivée par une précommande",
        })
        .select("id")
        .single();
      if (created.error) throw new Error(friendlyArtError(created.error));
      customerId = created.data.id as string;
    }
    const order = await s
      .from("art_orders")
      .insert({
        company_id: data.companyId,
        customer_id: customerId,
        product_id: r.product_id,
        quantity: r.quantity ?? 1,
        accessories: r.accessories ?? "",
        channel: r.source === "Formulaire" ? "Formulaire" : "Site",
        reservation_id: r.id,
        notes: [
          r.gift_for ? `Pour : ${String(r.gift_for)}` : "",
          r.message ? String(r.message) : "",
        ]
          .filter(Boolean)
          .join(" · "),
      })
      .select("*")
      .single();
    if (order.error) throw new Error(friendlyArtError(order.error));
    return order.data as ArtRow;
  });

/** URSSAF : note qu'un mois est déclaré ou payé (les montants viennent de la vue art_monthly). */
export const markArtUrssaf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    company
      .extend({
        month: z.string().regex(/^\d{4}-\d{2}-01$/),
        declared_on: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable(),
        paid_on: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const { error } = await db(context).from("art_urssaf").upsert(
      {
        company_id: data.companyId,
        month: data.month,
        declared_on: data.declared_on,
        paid_on: data.paid_on,
      },
      { onConflict: "company_id,month" },
    );
    if (error) throw new Error(friendlyArtError(error));
    return { ok: true };
  });
