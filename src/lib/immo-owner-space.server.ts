import type { ImmoDb } from "./immo-persist";
import type { Row } from "./immo";
import { OWNER_DOC_KINDS } from "./immo-owner-actions.server";

type OwnerTicket = {
  id: string;
  property_id: string;
  subject: string;
  type: string;
  priority: string;
  status: string;
  created_at: string;
  quote_amount: number | null;
  quote_label: string;
  owner_decision: string;
  owner_comment: string;
};
/** Données de l'espace d'un propriétaire (liens VIP historiques et comptes) : biens, loyers du mois, interventions, comptes rendus, documents. */
export async function ownerSpaceData(s: ImmoDb, cid: string, owner: string, today: string) {
  const [props, payouts] = await Promise.all([
    s
      .from("immo_properties")
      .select("id,ref,address,city,status,management_fee_rate")
      .eq("company_id", cid)
      .eq("owner_name", owner),
    s
      .from("immo_owner_payouts")
      .select("period,rents_collected,fees_ttc,expenses,net_amount,paid_on,comment")
      .eq("company_id", cid)
      .eq("owner_name", owner)
      .order("period", { ascending: false })
      .limit(24),
  ]);
  const propRows = (props.data ?? []) as Row[];
  const ids = propRows.map((p) => String(p.id));
  const none = ["00000000-0000-0000-0000-000000000000"];
  const monthStart = `${today.slice(0, 7)}-01`;
  const [leases, tickets] = await Promise.all([
    s
      .from("immo_leases")
      .select("id,property_id,tenant_name,rent_hc,charges,status")
      .eq("company_id", cid)
      .in("property_id", ids.length ? ids : none),
    s
      .from("immo_tickets")
      .select(
        "id,property_id,subject,type,priority,status,created_at,quote_amount,quote_label,owner_decision,owner_comment,owner_decided_at",
      )
      .eq("company_id", cid)
      .in("property_id", ids.length ? ids : none)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);
  const leaseRows = (leases.data ?? []) as Row[];
  const leaseIds = leaseRows.map((l) => String(l.id));
  const [calls, docs] = await Promise.all([
    s
      .from("immo_rent_calls")
      .select("lease_id,amount_due,amount_paid,paid_on,period")
      .eq("company_id", cid)
      .eq("period", monthStart)
      .in("lease_id", leaseIds.length ? leaseIds : none),
    s
      .from("immo_documents")
      .select("id,lease_id,kind,label,created_at")
      .eq("company_id", cid)
      .in("kind", OWNER_DOC_KINDS)
      .in("lease_id", leaseIds.length ? leaseIds : none)
      .order("created_at", { ascending: false })
      .limit(60),
  ]);
  const callRows = (calls.data ?? []) as Row[];
  const label = (p: Row) => [p.address, p.city].filter(Boolean).join(", ");
  return {
    owner: {
      name: owner,
      properties: propRows.map((p) => {
        const lease = leaseRows.find(
          (l) => l.property_id === p.id && String(l.status ?? "") !== "Terminé",
        );
        const call = lease ? callRows.find((c) => c.lease_id === lease.id) : undefined;
        const due = Number(call?.amount_due ?? 0),
          paid = Number(call?.amount_paid ?? 0);
        return {
          ref: String(p.ref ?? ""),
          label: label(p),
          status: String(p.status ?? ""),
          feeRate: Number(p.management_fee_rate ?? 0),
          tenant: lease ? String(lease.tenant_name ?? "") : "",
          rent: lease ? Number(lease.rent_hc ?? 0) + Number(lease.charges ?? 0) : 0,
          rentState: !lease
            ? ("vacant" as const)
            : !call
              ? ("non_appele" as const)
              : paid >= due && due > 0
                ? ("paye" as const)
                : paid > 0
                  ? ("partiel" as const)
                  : ("attente" as const),
        };
      }),
      payouts: ((payouts.data ?? []) as Row[]).map((r) => ({
        period: String(r.period),
        collected: Number(r.rents_collected ?? 0),
        fees: Number(r.fees_ttc ?? 0),
        expenses: Number(r.expenses ?? 0),
        net: Number(r.net_amount ?? 0),
        paidOn: r.paid_on ? String(r.paid_on) : null,
        comment: String(r.comment ?? ""),
      })),
      tickets: ((tickets.data ?? []) as unknown as OwnerTicket[]).map((t) => ({
        id: String(t.id),
        subject: String(t.subject ?? ""),
        type: String(t.type ?? ""),
        priority: String(t.priority ?? ""),
        status: String(t.status ?? ""),
        date: String(t.created_at ?? ""),
        property: label(propRows.find((p) => p.id === t.property_id) ?? ({} as Row)),
        quoteAmount: t.quote_amount == null ? null : Number(t.quote_amount),
        quoteLabel: String(t.quote_label ?? ""),
        decision: String(t.owner_decision ?? ""),
        comment: String(t.owner_comment ?? ""),
      })),
      documents: ((docs.data ?? []) as Row[]).map((d) => {
        const lease = leaseRows.find((l) => l.id === d.lease_id);
        const prop = propRows.find((p) => p.id === lease?.property_id);
        return {
          id: String(d.id),
          kind: String(d.kind),
          label: String(d.label ?? ""),
          date: String(d.created_at ?? ""),
          property: prop ? label(prop) : "",
        };
      }),
    },
  };
}
