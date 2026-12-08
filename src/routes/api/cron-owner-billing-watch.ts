import { createFileRoute } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { SUSPEND_AFTER_DAYS, logOwnerAccess } from "@/lib/owner-protection.server";

const DAY = 86_400_000;

/**
 * Chaque matin : surveille les factures « profils propriétaires » envoyées aux agences.
 * Facture payée → classée, suspension levée. Échue → alerte pour l'administrateur (écran admin + e-mail).
 * Impayée depuis plus de 30 jours après l'échéance → les espaces propriétaires de l'agence sont suspendus.
 */
async function notifyAdmins(db: SupabaseClient, subject: string, text: string) {
  try {
    const admins = ((await db.from("platform_admins").select("user_id")).data ?? []) as {
      user_id: string;
    }[];
    const { sendEmail } = await import("@/lib/email.server");
    for (const a of admins) {
      const u = await db.auth.admin.getUserById(a.user_id);
      const to = u.data.user?.email;
      if (to) await sendEmail({ to, subject, text });
    }
  } catch (e) {
    console.error("[billing-watch] e-mail non envoyé", e instanceof Error ? e.message : e);
  }
}

async function run(request: Request) {
  const denied = await authenticateCronRequest(request);
  if (denied) return denied;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient;
  const { getInvoiceStatus } = await import("@/lib/stripe.server");
  const runs = ((
    await db
      .from("immo_owner_billing_runs")
      .select("company_id,period,invoice_id,status,amount_cents")
      .not("invoice_id", "is", null)
      .neq("status", "payee")
  ).data ?? []) as {
    company_id: string;
    period: string;
    invoice_id: string;
    amount_cents: number;
  }[];
  const names = new Map(
    (
      ((await db.from("companies").select("id,name")).data ?? []) as { id: string; name: string }[]
    ).map((c) => [c.id, c.name]),
  );
  const out: string[] = [];
  const unpaidCompanies = new Set<string>();
  for (const r of runs) {
    const st = await getInvoiceStatus(r.invoice_id).catch(() => null);
    if (!st) continue;
    if (st.status === "paid" || st.status === "void") {
      await db
        .from("immo_owner_billing_runs")
        .update({ status: "payee" })
        .eq("company_id", r.company_id)
        .eq("period", r.period);
      await db
        .from("platform_alerts")
        .update({ resolved_at: new Date().toISOString() })
        .eq("company_id", r.company_id)
        .like("ref", `${r.invoice_id}:%`)
        .is("resolved_at", null);
      continue;
    }
    const due = st.dueDate ? st.dueDate * 1000 : null;
    if (due === null || Date.now() <= due) continue;
    const overdue = Math.floor((Date.now() - due) / DAY);
    const name = names.get(r.company_id) ?? r.company_id;
    const eur = `${(r.amount_cents / 100).toLocaleString("fr-FR")} €`;
    const alert = await db.from("platform_alerts").insert({
      kind: "facture_echue",
      ref: `${r.invoice_id}:echue`,
      company_id: r.company_id,
      message: `${name} : facture de ${eur} (${r.period.slice(0, 7)}) échue depuis ${overdue} jour(s).`,
    });
    if (!alert.error) {
      await notifyAdmins(
        db,
        `LENK OS : facture impayée — ${name}`,
        `${name} n'a pas réglé la facture des profils propriétaires de ${r.period.slice(0, 7)} (${eur}), échue depuis ${overdue} jour(s).\nSans paiement, ses espaces propriétaires seront suspendus ${SUSPEND_AFTER_DAYS} jours après l'échéance.`,
      );
      out.push(`${name}: alerte échéance`);
    }
    if (overdue >= SUSPEND_AFTER_DAYS || st.status === "uncollectible") {
      unpaidCompanies.add(r.company_id);
      const ins = await db
        .from("immo_agency_suspensions")
        .insert({ company_id: r.company_id, invoice_id: r.invoice_id });
      if (!ins.error) {
        await logOwnerAccess(db, {
          companyId: r.company_id,
          action: "suspension",
          detail: { invoice: r.invoice_id, overdueDays: overdue },
        });
        await db.from("platform_alerts").insert({
          kind: "agence_suspendue",
          ref: `${r.invoice_id}:suspendue`,
          company_id: r.company_id,
          message: `${name} : espaces propriétaires suspendus (facture impayée depuis ${overdue} jours).`,
        });
        await notifyAdmins(
          db,
          `LENK OS : agence suspendue — ${name}`,
          `Les espaces propriétaires de ${name} sont suspendus (facture de ${r.period.slice(0, 7)} impayée depuis ${overdue} jours). Ils rouvriront automatiquement dès le paiement.`,
        );
        out.push(`${name}: suspendue`);
      }
    }
  }
  // Levée automatique : plus aucune facture impayée au-delà du délai.
  const susp = ((await db.from("immo_agency_suspensions").select("company_id")).data ?? []) as {
    company_id: string;
  }[];
  for (const s of susp)
    if (!unpaidCompanies.has(s.company_id)) {
      await db.from("immo_agency_suspensions").delete().eq("company_id", s.company_id);
      await logOwnerAccess(db, { companyId: s.company_id, action: "suspension_levee" });
      out.push(`${names.get(s.company_id) ?? s.company_id}: suspension levée`);
    }
  return new Response(out.join("\n") || "rien à signaler");
}

export const Route = createFileRoute("/api/cron-owner-billing-watch")({
  server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } },
});
