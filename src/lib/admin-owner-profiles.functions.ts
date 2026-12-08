import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  ownerAccessOpen,
  ownerProfilesMonthlyCents,
  OWNER_DEFAULT_PRICE_CENTS,
} from "./owner-pricing";

/** Administrateur de la plateforme : profils propriétaires de chaque agence, comment ils ont été payés, et état de la dernière facture. */
export const getAdminOwnerProfiles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as SupabaseClient;
    const admin = await db
      .from("platform_admins")
      .select("user_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!admin.data) throw new Error("Accès réservé à l'administrateur de la plateforme.");
    const [ownerAccounts, autoAccounts, ownerBilling, autoBilling, runs, companies] =
      await Promise.all([
        db.from("immo_owner_accounts").select("company_id,paid_until,revoked_at,paid_via"),
        db.from("auto_client_accounts").select("company_id,paid_until,revoked_at,paid_via"),
        db.from("immo_owner_billing").select("company_id,price_cents,stripe_charges_enabled"),
        db.from("auto_vip_billing").select("company_id,price_cents"),
        db
          .from("immo_owner_billing_runs")
          .select("company_id,period,profiles,amount_cents,invoice_id")
          .order("period", { ascending: false }),
        db.from("companies").select("id,name"),
      ]);
    if (ownerAccounts.error || ownerBilling.error || runs.error || companies.error)
      throw new Error("Données indisponibles");
    // Espaces VIP du négoce automobile : comptés comme les profils propriétaires (tables absentes ailleurs : ignorées).
    const accounts = { data: [...(ownerAccounts.data ?? []), ...(autoAccounts.data ?? [])] };
    const billing = {
      data: [
        ...(ownerBilling.data ?? []),
        ...((autoBilling.data ?? []) as { company_id: string; price_cents: number }[]).map((b) => ({
          ...b,
          stripe_charges_enabled: false,
        })),
      ],
    };
    const price = new Map(
      (billing.data as { company_id: string; price_cents: number }[]).map((b) => [
        b.company_id,
        b.price_cents,
      ]),
    );
    const online = new Map(
      (billing.data as { company_id: string; stripe_charges_enabled: boolean }[]).map((b) => [
        b.company_id,
        b.stripe_charges_enabled,
      ]),
    );
    const names = new Map(
      (companies.data as { id: string; name: string }[]).map((c) => [c.id, c.name]),
    );
    type Acc = {
      company_id: string;
      paid_until: string | null;
      revoked_at: string | null;
      paid_via: string | null;
    };
    const by = new Map<string, { stripe: number; manuel: number; attente: number }>();
    for (const a of accounts.data as Acc[]) {
      const x = by.get(a.company_id) ?? { stripe: 0, manuel: 0, attente: 0 };
      if (a.revoked_at) continue;
      if (!ownerAccessOpen(price.get(a.company_id) ?? OWNER_DEFAULT_PRICE_CENTS, a.paid_until))
        x.attente++;
      else if (a.paid_via === "stripe") x.stripe++;
      else x.manuel++;
      by.set(a.company_id, x);
    }
    const last = new Map<
      string,
      { period: string; profiles: number; amount_cents: number; invoice_id: string | null }
    >();
    for (const r of runs.data as {
      company_id: string;
      period: string;
      profiles: number;
      amount_cents: number;
      invoice_id: string | null;
    }[])
      if (!last.has(r.company_id)) last.set(r.company_id, r);
    const { getInvoiceStatus } = await import("./stripe.server");
    const rows = [];
    for (const [companyId, c] of by) {
      const run = last.get(companyId);
      let invoice: { status: string; dueDate: number | null } | null = null;
      if (run?.invoice_id)
        invoice = await getInvoiceStatus(run.invoice_id).catch(() => ({
          status: "inconnu",
          dueDate: null,
        }));
      const active = c.stripe + c.manuel;
      rows.push({
        companyId,
        name: names.get(companyId) ?? companyId,
        onlinePayment: Boolean(online.get(companyId)),
        stripe: c.stripe,
        manuel: c.manuel,
        attente: c.attente,
        monthlyCostCents: ownerProfilesMonthlyCents(c.manuel),
        active,
        lastRun: run
          ? {
              period: run.period,
              profiles: run.profiles,
              amountCents: run.amount_cents,
              invoiceId: run.invoice_id,
              status: invoice?.status ?? null,
              dueDate: invoice?.dueDate ?? null,
            }
          : null,
      });
    }
    return rows.sort((a, b) => b.active - a.active);
  });

async function adminDb(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient;
  const admin = await db
    .from("platform_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (!admin.data) throw new Error("Accès réservé à l'administrateur de la plateforme.");
  return db;
}

/** Alertes ouvertes (factures échues, agences suspendues) et agences actuellement suspendues. */
export const getAdminAlerts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await adminDb(context.userId);
    const [alerts, susp] = await Promise.all([
      db
        .from("platform_alerts")
        .select("id,kind,message,created_at")
        .is("resolved_at", null)
        .order("created_at", { ascending: false })
        .limit(50),
      db.from("immo_agency_suspensions").select("company_id,since"),
    ]);
    return {
      alerts: (alerts.data ?? []) as {
        id: string;
        kind: string;
        message: string;
        created_at: string;
      }[],
      suspended: ((susp.data ?? []) as { company_id: string }[]).map((s) => s.company_id),
    };
  });

/** Journal des ouvertures et coupures d'accès propriétaires (invitations, paiements, coupures, suspensions). */
export const getOwnerAccessLog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await adminDb(context.userId);
    const [log, companies] = await Promise.all([
      db
        .from("immo_owner_access_log")
        .select("id,company_id,owner_name,action,detail,created_at")
        .order("created_at", { ascending: false })
        .limit(200),
      db.from("companies").select("id,name"),
    ]);
    const names = new Map(
      ((companies.data ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]),
    );
    return (
      (log.data ?? []) as {
        id: string;
        company_id: string;
        owner_name: string | null;
        action: string;
        created_at: string;
      }[]
    ).map((l) => ({ ...l, agency: names.get(l.company_id) ?? l.company_id }));
  });
