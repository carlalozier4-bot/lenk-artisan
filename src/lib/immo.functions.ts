import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { feeInvoiceLine, isImmoTable, type ImmoTable, type Row } from "./immo";
import { documentTotals } from "./operations";
import { persistImmo, type ImmoDb } from "./immo-persist";

const db = (context: { supabase: unknown }) => context.supabase as ImmoDb;

const tableSchema = z.custom<ImmoTable>(isImmoTable, "Module inconnu");

export const listImmo = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ table: tableSchema, companyId: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const order =
      data.table === "immo_hoguet_register"
        ? "order_no"
        : data.table === "immo_appointments"
          ? "starts_at"
          : data.table === "immo_fee_scale"
            ? "min_price"
            : "created_at";
    const asc =
      data.table === "immo_hoguet_register" ||
      data.table === "immo_fee_scale" ||
      data.table === "immo_appointments";
    const { data: rows, error } = await db(context)
      .from(data.table)
      .select(
        data.table === "immo_visit_slips"
          ? "id,company_id,negotiator_id,mandate_id,visited_at,visitor_name,visitor_phone,visitor_email,property_label,feedback_interest,feedback_positive,feedback_negative,feedback_price,created_at"
          : data.table === "immo_inspections"
            ? "id,company_id,lease_id,kind,done_on,keys_count,meters,remarks,conforming,signed_on,created_at,water_cold,water_hot,elec_index,elec_hc_index,gas_index,heating,keys_detail,smoke_detector,general_state"
            : "*",
      )
      .eq("company_id", data.companyId)
      .order(order, { ascending: asc });
    if (error) throw new Error(error.message);
    return (rows ?? []) as Row[];
  });

export const saveImmo = createServerFn({ method: "POST" })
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
  .handler(async ({ data, context }) => {
    const row = await persistImmo(db(context), data.companyId, data.table, data.id, data.values);
    // Rendez-vous créé avec l'e-mail du client : confirmation envoyée tout de suite.
    if (data.table === "immo_appointments" && !data.id && row.client_email) {
      const { notifyNewAppointment } = await import("./immo-appointments.server");
      await notifyNewAppointment(db(context) as never, row.id);
    }
    return row;
  });

export const deleteImmo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ table: tableSchema, companyId: z.string().uuid(), id: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    if (data.table === "immo_hoguet_register" || data.table === "immo_visit_slips")
      throw new Error(
        "Cette ligne ne peut pas être supprimée : registre des mandats (loi Hoguet) ou bon de visite signé.",
      );
    if (data.table === "immo_owner_payouts")
      throw new Error(
        "Un compte rendu de gestion ne se supprime pas : il fait foi pour le propriétaire.",
      );
    if (data.table === "immo_rent_calls") {
      const { data: c } = await db(context)
        .from("immo_rent_calls")
        .select("amount_paid")
        .eq("id", data.id)
        .eq("company_id", data.companyId)
        .maybeSingle();
      if (c && Number(c.amount_paid) > 0)
        throw new Error(
          "Cet appel de loyer a déjà un encaissement : il ne peut pas être supprimé.",
        );
    }
    const { error } = await db(context)
      .from(data.table)
      .delete()
      .eq("id", data.id)
      .eq("company_id", data.companyId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Facture d'honoraires en un clic : crée un BROUILLON de facture (module Factures du socle) à partir d'une transaction,
 * relie la transaction à la facture. L'émission (numéro définitif, facture électronique, comptabilité, TVA) se fait
 * ensuite depuis « Factures d'honoraires », après relecture.
 */
export const createFeeInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        transactionId: z.string().uuid(),
        payer: z.enum(["vendeur", "acquereur"]),
        clientId: z.string().uuid().optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    const { data: t, error } = await s
      .from("immo_transactions")
      .select("*")
      .eq("company_id", data.companyId)
      .eq("id", data.transactionId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!t) throw new Error("Transaction introuvable.");
    if (t.invoice_id) {
      const { data: inv } = await s
        .from("invoices")
        .select("id")
        .eq("id", t.invoice_id)
        .maybeSingle();
      if (inv) throw new Error("Cette transaction a déjà sa facture.");
    }
    if (t.status === "Annulée") throw new Error("Transaction annulée : pas de facture.");
    if (Number(t.fee_ht) <= 0) throw new Error("Honoraires nuls : vérifiez le montant et le taux.");
    const vat = Math.round(Number(t.vat_rate) * 1000) / 10;
    if (![0, 5.5, 10, 20].includes(vat))
      throw new Error("Taux de TVA non pris en charge sur une facture (0, 5,5, 10 ou 20 %).");
    let mandate: Row | null = null;
    if (t.mandate_id)
      mandate = ((
        await s
          .from("immo_mandates")
          .select("ref,seller_client_id")
          .eq("id", t.mandate_id)
          .maybeSingle()
      ).data ?? null) as Row | null;

    // Client payeur : celui choisi, sinon le vendeur du mandat, sinon un client du même nom, sinon un nouveau client.
    const payerName = String(data.payer === "vendeur" ? t.seller_name : t.buyer_name).trim();
    let clientId = data.clientId ?? null;
    if (clientId) {
      const { data: c } = await s
        .from("clients")
        .select("id")
        .eq("company_id", data.companyId)
        .eq("id", clientId)
        .maybeSingle();
      if (!c) throw new Error("Client introuvable dans votre agence.");
    } else if (data.payer === "vendeur" && mandate?.seller_client_id)
      clientId = String(mandate.seller_client_id);
    else {
      if (!payerName) throw new Error("Nom du payeur manquant sur la transaction.");
      const { data: same } = await s
        .from("clients")
        .select("id")
        .eq("company_id", data.companyId)
        .ilike("name", payerName)
        .limit(1);
      if (same?.[0]) clientId = String(same[0].id);
      else {
        const created = await s
          .from("clients")
          .insert({
            company_id: data.companyId,
            name: payerName,
            notes: `Créé depuis la transaction ${t.ref}`,
            client_type: "particulier",
            material_markup: 0,
          })
          .select("id")
          .single();
        if (created.error) throw new Error(created.error.message);
        clientId = String(created.data.id);
      }
    }
    const line = {
      ...feeInvoiceLine({ ...(t as Row), mandate_ref: mandate?.ref ?? null }),
      vatRate: vat as 0 | 5.5 | 10 | 20,
    };
    const totals = documentTotals([line], 0, 0, 0);
    const inserted = await s
      .from("invoices")
      .insert({
        company_id: data.companyId,
        client_id: clientId,
        project_id: null,
        name: `Honoraires ${t.ref}${t.property_label ? ` — ${t.property_label}` : ""}`.slice(
          0,
          200,
        ),
        lines: [line],
        total_ht: totals.monthHT,
        vat_amount: totals.totalVAT,
        total_ttc: totals.grossTTC,
        payable_ttc: totals.payableTTC,
        retention_rate: 0,
        prorata_rate: 0,
        advance_ht: 0,
        tva_rate: vat,
        status: "Brouillon",
        due_date: t.act_date,
        order_reference: String(mandate?.ref ?? t.ref ?? "").slice(0, 60),
        notes:
          "Honoraires de transaction exigibles à la réitération de la vente par acte authentique (loi n° 70-9 du 2 janvier 1970).",
        number: `BROUILLON-${crypto.randomUUID().slice(0, 12).toUpperCase()}`,
      })
      .select("id")
      .single();
    if (inserted.error) throw new Error(inserted.error.message);
    const link = await s
      .from("immo_transactions")
      .update({ invoice_id: inserted.data.id })
      .eq("company_id", data.companyId)
      .eq("id", t.id);
    if (link.error)
      throw new Error(`Facture créée, mais liaison impossible : ${link.error.message}`);
    return { invoiceId: String(inserted.data.id), totalTtc: totals.grossTTC };
  });
