import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { immoAlerts, type Row } from "@/lib/immo";
import { leasesMissingCall, rentCallAmounts, rentCallPeriods } from "@/lib/immo-rental";
import { attachRecoverableExpenses } from "@/lib/immo-recharges";

/**
 * Chaque matin : alertes immobilières de chaque agence (mandat à échéance ou échu, acquéreur à relancer, clôture de plus
 * de 3 mois sans acte, diagnostic expiré ou incomplet, honoraires à encaisser après l'acte, attestation de négociateur).
 * Elles rejoignent les alertes dirigeant : visibles dans l'application et envoyées dans l'e-mail récapitulatif du matin.
 */
const KIND: Record<string, string> = {
  m: "immo_mandat",
  o: "immo_relance",
  o4: "immo_cloture",
  g: "immo_diagnostic",
  t: "immo_honoraires",
  n: "immo_attestation",
  lp: "immo_loyer_impaye",
  lr: "immo_revision_loyer",
  le: "immo_fin_bail",
  lc: "immo_conge_bailleur",
  la: "immo_assurance",
  ld: "immo_depot_garantie",
  li: "immo_edl_entree",
};

/** owner_alerts.ref_id est un uuid : on en dérive un, stable pour une agence et un jour (une seule alerte par jour). */
async function dayUuid(companyId: string, day: string) {
  const h = Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${companyId}:${day}`)),
    ),
  )
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function run(request: Request) {
  const denied = await authenticateCronRequest(request);
  if (denied) return denied;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
  const { raiseAlert } = await import("@/lib/owner-alerts.server");
  // Une fois par mois, au jour choisi par chaque agence (26 par défaut), l'appel de loyer du mois SUIVANT est créé pour tous
  // ses baux (sans doublon : un appel par bail et par mois ; le mois d'entrée et de sortie sont calculés au prorata).
  // Un bail entré dans le mois en cours reçoit aussi son appel du mois en cours.
  const parisDay = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
  const [allLeases, allCalls, settings] = await Promise.all([
    db.from("immo_leases").select("*").neq("status", "Terminé").limit(20000),
    db
      .from("immo_rent_calls")
      .select("id,lease_id,period")
      .gte("period", `${parisDay.slice(0, 7)}-01`)
      .limit(20000),
    db.from("immo_settings").select("company_id,rent_call_day").limit(20000),
  ]);
  let created = 0;
  if (!allLeases.error && !allCalls.error) {
    const dayOf = new Map(
      ((settings.data ?? []) as { company_id: string; rent_call_day: number }[]).map((x) => [
        x.company_id,
        x.rent_call_day,
      ]),
    );
    const toInsert: Record<string, unknown>[] = [];
    const byCompany = new Map<string, Row[]>();
    for (const l of (allLeases.data ?? []) as (Row & { company_id: string })[])
      byCompany.set(l.company_id, [...(byCompany.get(l.company_id) ?? []), l]);
    for (const [cid, leases] of byCompany) {
      const plan = rentCallPeriods(parisDay, dayOf.get(cid));
      const newThisMonth = leases.filter((l) =>
        String(l.start_on ?? "").startsWith(parisDay.slice(0, 7)),
      );
      const wanted: [string, Row[]][] = [[plan.currentForNew, newThisMonth]];
      if (plan.next) wanted.push([plan.next, leases]);
      for (const [period, set] of wanted)
        for (const l of leasesMissingCall(set, (allCalls.data ?? []) as Row[], period)) {
          const a = rentCallAmounts(l, period)!;
          toInsert.push({
            company_id: cid,
            lease_id: l.id,
            period,
            rent_hc: a.rent_hc,
            charges: a.charges,
          });
        }
    }
    if (toInsert.length) {
      const ins = await db.from("immo_rent_calls").upsert(toInsert, {
        onConflict: "lease_id,period",
        ignoreDuplicates: true,
      });
      if (!ins.error) created = toInsert.length;
    }
    await attachRecoverableExpenses(db as never);
  }
  const [
    mandates,
    opportunities,
    diagnostics,
    transactions,
    negotiators,
    properties,
    leases,
    rentCalls,
    inspections,
  ] = await Promise.all(
    [
      "immo_mandates",
      "immo_opportunities",
      "immo_diagnostics",
      "immo_transactions",
      "immo_negotiators",
      "immo_properties",
      "immo_leases",
      "immo_rent_calls",
      "immo_inspections",
    ].map((t) =>
      db
        .from(t)
        .select(t === "immo_inspections" ? "id,company_id,lease_id,kind,conforming,signed_on" : "*")
        .limit(20000),
    ),
  );
  for (const r of [
    mandates,
    opportunities,
    diagnostics,
    transactions,
    negotiators,
    properties,
    leases,
    rentCalls,
    inspections,
  ])
    if (r!.error) return new Response("Erreur lecture", { status: 500 });
  const rows = (r: { data: unknown }) => (r.data ?? []) as (Row & { company_id: string })[];
  const all = {
    mandates: rows(mandates!),
    opportunities: rows(opportunities!),
    diagnostics: rows(diagnostics!),
    transactions: rows(transactions!),
    negotiators: rows(negotiators!),
    properties: rows(properties!),
    leases: rows(leases!),
    rentCalls: rows(rentCalls!),
    inspections: rows(inspections!),
  };
  const companies = [
    ...new Set(
      Object.values(all)
        .flat()
        .map((r) => r.company_id),
    ),
  ];
  const today = new Date(
    `${new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" })}T12:00:00Z`,
  );
  let raised = 0;
  for (const cid of companies) {
    const of = (list: (Row & { company_id: string })[]) => list.filter((r) => r.company_id === cid);
    const alerts = immoAlerts(
      {
        mandates: of(all.mandates),
        opportunities: of(all.opportunities),
        diagnostics: of(all.diagnostics),
        transactions: of(all.transactions),
        negotiators: of(all.negotiators),
        properties: of(all.properties),
        leases: of(all.leases),
        rentCalls: of(all.rentCalls),
        inspections: of(all.inspections),
      },
      today,
    );
    for (const a of alerts) {
      const dash = a.id.indexOf("-"),
        prefix = a.id.slice(0, dash),
        refId = a.id.slice(dash + 1);
      const kind = KIND[prefix];
      if (!kind) continue;
      await raiseAlert(db, {
        companyId: cid,
        kind,
        refId,
        level: a.level,
        title: a.title,
        message: a.detail,
      });
      raised++;
    }
  }
  // Alerte quotidienne : relevé bancaire à déposer (sans lui, pas de rapprochement des loyers, et les relances sont suspendues).
  let statementAlerts = 0;
  try {
    const cids = [
      ...new Set(((allLeases.data ?? []) as { company_id: string }[]).map((l) => l.company_id)),
    ];
    for (const cid of cids) {
      const last = await db
        .from("bank_transactions")
        .select("created_at")
        .eq("company_id", cid)
        .order("created_at", { ascending: false })
        .limit(1);
      const at = (last.data?.[0] as { created_at?: string } | undefined)?.created_at;
      const age = at ? Date.now() - new Date(at).getTime() : Infinity;
      if (age > 20 * 3_600_000) {
        await db
          .from("owner_alerts")
          .update({ resolved_at: new Date().toISOString() })
          .eq("company_id", cid)
          .eq("kind", "immo_releve_bancaire")
          .is("resolved_at", null);
        await raiseAlert(db, {
          companyId: cid,
          kind: "immo_releve_bancaire",
          refId: await dayUuid(cid, parisDay),
          level: "warning",
          title: "Déposez le relevé bancaire du jour",
          message: at
            ? `Dernier dépôt le ${new Date(at).toLocaleDateString("fr-FR")}. Sans relevé récent, les loyers payés ne sont pas repérés et les relances automatiques sont suspendues.`
            : "Aucun relevé déposé : les loyers payés ne peuvent pas être repérés et les relances automatiques sont suspendues.",
        });
        statementAlerts++;
      }
    }
  } catch {
    /* l'alerte ne bloque jamais le reste */
  }
  let remindersSent = 0;
  try {
    const { sendAutoReminders } = await import("@/lib/immo-reminders.server");
    remindersSent = await sendAutoReminders(db as never, parisDay);
  } catch {
    /* les relances ne bloquent jamais le récapitulatif */
  }
  let appointmentReminders = 0;
  try {
    const { sendAppointmentReminders } = await import("@/lib/immo-appointments.server");
    appointmentReminders = await sendAppointmentReminders(db as never, parisDay);
  } catch {
    /* les rappels de rendez-vous ne bloquent jamais le reste */
  }
  return Response.json({
    appointmentReminders,
    remindersSent,
    statementAlerts,
    companies: companies.length,
    evaluated: raised,
    rentCallsCreated: created,
  });
}

export const Route = createFileRoute("/api/cron-immo-alerts")({
  server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } },
});
