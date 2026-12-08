import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { ownerAccessOpen, ownerProfilesMonthlyCents } from "@/lib/owner-pricing";

/**
 * Le 1er de chaque mois : facture de chaque agence pour le mois écoulé, selon le nombre de profils propriétaires actifs
 * (accès non coupé et réglé, ou gratuit). Une seule facture par agence et par mois (table + clés d'idempotence Stripe).
 */
async function run(request: Request) {
  const denied = await authenticateCronRequest(request);
  if (denied) return denied;
  const paris = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
  if (!paris.endsWith("-01")) return new Response("pas le 1er du mois", { status: 200 });
  const d = new Date(`${paris}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  const period = `${d.toISOString().slice(0, 7)}-01`;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
  const { createCustomer, billOwnerProfiles } = await import("@/lib/stripe.server");
  // Profils propriétaires (immobilier) et espaces VIP du négoce automobile : même règle de facturation.
  const pick = "company_id,paid_until,revoked_at,paid_via,created_at";
  const [ownerRows, autoRows] = await Promise.all([
    db.from("immo_owner_accounts").select(pick),
    db.from("auto_client_accounts").select(pick),
  ]);
  const accounts = [...(ownerRows.data ?? []), ...(autoRows.data ?? [])] as
    | {
        company_id: string;
        paid_until: string | null;
        paid_via: string | null;
        revoked_at: string | null;
        created_at: string;
      }[]
    | null;
  // Tout profil dont l'accès a été ouvert à un moment du mois est dû : couper puis rouvrir autour du 1er ne fait rien gagner.
  const start = new Date(`${period}T00:00:00Z`).getTime();
  const end = new Date(`${paris}T00:00:00Z`).getTime();
  const [ownerPrices, autoPrices] = await Promise.all([
    db.from("immo_owner_billing").select("company_id,price_cents"),
    db.from("auto_vip_billing").select("company_id,price_cents"),
  ]);
  const prices = new Map(
    (
      [...(ownerPrices.data ?? []), ...(autoPrices.data ?? [])] as {
        company_id: string;
        price_cents: number;
      }[]
    ).map((b) => [b.company_id, b.price_cents]),
  );
  const count = new Map<string, number>();
  for (const a of accounts ?? [])
    // Les profils payés en ligne ont déjà rapporté la part de LENK OS au moment du paiement : on ne les refacture pas.
    if (
      a.paid_via !== "stripe" &&
      new Date(a.created_at).getTime() < end &&
      (!a.revoked_at || new Date(a.revoked_at).getTime() >= start) &&
      ownerAccessOpen(prices.get(a.company_id) ?? 4900, a.paid_until, start)
    )
      count.set(a.company_id, (count.get(a.company_id) ?? 0) + 1);
  const out: string[] = [];
  for (const [companyId, profiles] of count) {
    const amount = ownerProfilesMonthlyCents(profiles);
    if (amount < 50) continue;
    const done = await db
      .from("immo_owner_billing_runs")
      .select("company_id")
      .eq("company_id", companyId)
      .eq("period", period)
      .maybeSingle();
    if (done.data) continue;
    try {
      const co = (
        await db
          .from("companies")
          .select("id,name,email,stripe_customer_id")
          .eq("id", companyId)
          .maybeSingle()
      ).data as {
        id: string;
        name: string;
        email: string;
        stripe_customer_id: string | null;
      } | null;
      if (!co) continue;
      let customerId = co.stripe_customer_id;
      if (!customerId) {
        customerId = (await createCustomer({ companyId, email: co.email, name: co.name })).id;
        await db.from("companies").update({ stripe_customer_id: customerId }).eq("id", companyId);
      }
      const inv = await billOwnerProfiles({
        companyId,
        customerId,
        period,
        profiles,
        amountCents: amount,
      });
      await db.from("immo_owner_billing_runs").insert({
        company_id: companyId,
        period,
        profiles,
        amount_cents: amount,
        invoice_id: inv.invoiceId,
      });
      out.push(`${companyId}: ${profiles} profil(s), ${amount / 100} €`);
    } catch (e) {
      console.error(
        "[owner-profiles] facturation en échec",
        companyId,
        e instanceof Error ? e.message : e,
      );
      out.push(`${companyId}: erreur`);
    }
  }
  return new Response(`${period}\n${out.join("\n") || "rien à facturer"}`);
}

export const Route = createFileRoute("/api/cron-owner-profiles-billing")({
  server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } },
});
