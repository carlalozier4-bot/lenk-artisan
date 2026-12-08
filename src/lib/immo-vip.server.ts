import { ACTIVE_MANDATE_STATUSES, type Row } from "./immo";
import {
  anonymizedFeedback,
  buyerChecklist,
  buyerSteps,
  sellerSteps,
  stageLabel,
  type VipKind,
} from "./immo-vip";
import type { ImmoDb } from "./immo-persist";

/**
 * Données d'un espace VIP à partir de la description d'un lien (type, dossier, nom du client).
 * Utilisé par le lien privé (readImmoVip) et par les espaces avec compte (vendeur, bailleur, acquéreur).
 * Lectures limitées à l'entreprise et au dossier désignés par `link`.
 */
export type VipLinkLike = {
  id?: string;
  company_id: string;
  kind: string;
  client_name: string;
  message?: string | null;
  expires_at: string;
  mandate_id?: string | null;
  opportunity_id?: string | null;
  lease_id?: string | null;
  owner_name?: string | null;
};

export async function vipFromLink(s: ImmoDb, link: VipLinkLike) {
  const cid = String(link.company_id);
  if (link.id)
    await s
      .from("immo_vip_links")
      .update({ last_seen_at: new Date().toISOString() })
      .eq("id", link.id);
  const { data: company } = await s
    .from("companies")
    .select("name,email,phone,address")
    .eq("id", cid)
    .single();
  const agency = {
    name: String(company?.name ?? ""),
    email: String(company?.email ?? ""),
    phone: String(company?.phone ?? ""),
    address: String(company?.address ?? ""),
  };
  const base = {
    kind: link.kind as VipKind,
    clientName: String(link.client_name),
    message: String(link.message ?? ""),
    expiresAt: String(link.expires_at),
    agency,
  };
  const today = new Date().toISOString();

  if (link.kind === "locataire") {
    const { data: l } = await s
      .from("immo_leases")
      .select("id,property_id,tenant_name,rent_hc,charges,start_on,status")
      .eq("company_id", cid)
      .eq("id", link.lease_id)
      .maybeSingle();
    if (!l) throw new Error("Dossier introuvable.");
    const { data: p } = await s
      .from("immo_properties")
      .select("ref,address,city,owner_name,surface,rooms")
      .eq("company_id", cid)
      .eq("id", l.property_id)
      .maybeSingle();
    const { data: cs } = await s
      .from("immo_rent_calls")
      .select("period,rent_hc,charges,recharges,amount_due,amount_paid,paid_on")
      .eq("company_id", cid)
      .eq("lease_id", l.id)
      .order("period", { ascending: false })
      .limit(36);
    return {
      ...base,
      negotiator: "",
      steps: [],
      appointments: [] as { date: string; kind: string; place: string }[],
      tenant: {
        name: String(l.tenant_name ?? ""),
        rentHc: Number(l.rent_hc ?? 0),
        charges: Number(l.charges ?? 0),
        startOn: l.start_on ? String(l.start_on) : null,
        property: {
          ref: String(p?.ref ?? ""),
          address: String(p?.address ?? ""),
          city: String(p?.city ?? ""),
          ownerName: String(p?.owner_name ?? ""),
        },
        calls: ((cs ?? []) as Row[]).map((c) => ({
          period: String(c.period),
          rentHc: Number(c.rent_hc ?? 0),
          charges: Number(c.charges ?? 0),
          recharges: Number(c.recharges ?? 0),
          due: Number(c.amount_due ?? 0),
          paid: Number(c.amount_paid ?? 0),
          paidOn: c.paid_on ? String(c.paid_on) : null,
        })),
      },
    };
  }

  if (link.kind === "proprietaire") {
    const { isAgencySuspended, SUSPENDED_MESSAGE } = await import("./owner-protection.server");
    if (await isAgencySuspended(s as never, cid)) throw new Error(SUSPENDED_MESSAGE);
    const { ownerSpaceData } = await import("./immo-owner-space.server");
    return {
      ...base,
      negotiator: "",
      steps: [],
      appointments: [] as { date: string; kind: string; place: string }[],
      ...(await ownerSpaceData(s, cid, String(link.owner_name ?? ""), today)),
    };
  }

  if (link.kind === "acquereur") {
    const { data: o } = await s
      .from("immo_opportunities")
      .select("stage,status,mandate_id,value_fai,next_action,negotiator_id")
      .eq("company_id", cid)
      .eq("id", link.opportunity_id)
      .maybeSingle();
    if (!o) throw new Error("Dossier introuvable.");
    const m = o.mandate_id
      ? (
          await s
            .from("immo_mandates")
            .select("ref,property_type,city,surface,rooms,price_fai,dpe_class")
            .eq("company_id", cid)
            .eq("id", o.mandate_id)
            .maybeSingle()
        ).data
      : null;
    const neg = o.negotiator_id
      ? (await s.from("immo_negotiators").select("name").eq("id", o.negotiator_id).maybeSingle())
          .data
      : null;
    const rdv = o.mandate_id
      ? (((
          await s
            .from("immo_appointments")
            .select("starts_at,kind,place,status")
            .eq("company_id", cid)
            .eq("mandate_id", o.mandate_id)
            .gte("starts_at", today)
            .neq("status", "Annulé")
            .order("starts_at")
            .limit(5)
        ).data ?? []) as Row[])
      : [];
    const stage = Number(o.stage) || 1,
      won = o.status === "Gagné / Conclu";
    return {
      ...base,
      negotiator: String(neg?.name ?? ""),
      property: m
        ? {
            ref: String(m.ref),
            label: [m.property_type, m.city].filter(Boolean).join(" · "),
            surface: m.surface,
            rooms: m.rooms,
            priceFai: Number(m.price_fai ?? 0),
            dpe: String(m.dpe_class ?? ""),
          }
        : null,
      stage: stageLabel(stage),
      steps: buyerSteps(stage, won),
      checklist: buyerChecklist(stage),
      nextAction: String(o.next_action ?? ""),
      appointments: rdv
        .filter(
          (a) =>
            String(a.kind).startsWith("Signature") ||
            String(a.kind).includes("Remise") ||
            String(a.kind).includes("Contre-visite"),
        )
        .map((a) => ({
          date: String(a.starts_at),
          kind: String(a.kind),
          place: String(a.place ?? ""),
        })),
    };
  }

  const { data: m } = await s
    .from("immo_mandates")
    .select(
      "id,ref,mandate_type,property_type,city,surface,rooms,price_fai,status,expires_on,dpe_class,negotiator_id",
    )
    .eq("company_id", cid)
    .eq("id", link.mandate_id)
    .maybeSingle();
  if (!m) throw new Error("Dossier introuvable.");
  const [slips, opps, rdv, ddt, neg] = await Promise.all([
    s
      .from("immo_visit_slips")
      .select("visited_at,feedback_interest,feedback_positive,feedback_negative,feedback_price")
      .eq("company_id", cid)
      .eq("mandate_id", m.id)
      .order("visited_at", { ascending: false }),
    s
      .from("immo_opportunities")
      .select("stage,status")
      .eq("company_id", cid)
      .eq("mandate_id", m.id),
    s
      .from("immo_appointments")
      .select("starts_at,kind,status")
      .eq("company_id", cid)
      .eq("mandate_id", m.id)
      .gte("starts_at", today)
      .neq("status", "Annulé")
      .order("starts_at")
      .limit(5),
    s
      .from("immo_diagnostics")
      .select("status,dpe_class,done_on")
      .eq("company_id", cid)
      .eq("mandate_id", m.id)
      .order("created_at", { ascending: false })
      .limit(1),
    m.negotiator_id
      ? s.from("immo_negotiators").select("name").eq("id", m.negotiator_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const visits = (slips.data ?? []) as Row[],
    deals = (opps.data ?? []) as Row[];
  const month = today.slice(0, 7);
  const interests = visits.map((v) => Number(v.feedback_interest)).filter((n) => n > 0);
  return {
    ...base,
    negotiator: String((neg as { data: { name?: string } | null }).data?.name ?? ""),
    property: {
      ref: String(m.ref),
      label: [m.property_type, m.city].filter(Boolean).join(" · "),
      surface: m.surface,
      rooms: m.rooms,
      priceFai: Number(m.price_fai ?? 0),
      dpe: String(m.dpe_class ?? ""),
      mandateType: String(m.mandate_type),
      expiresOn: m.expires_on ? String(m.expires_on) : null,
      active: ACTIVE_MANDATE_STATUSES.includes(String(m.status)),
    },
    steps: sellerSteps(String(m.status)),
    stats: {
      visits: visits.length,
      visitsThisMonth: visits.filter((v) => String(v.visited_at ?? "").startsWith(month)).length,
      avgInterest: interests.length
        ? Math.round((interests.reduce((a, b) => a + b, 0) / interests.length) * 10) / 10
        : null,
      activeBuyers: deals.filter((d) => d.status === "En cours").length,
      offers: deals.filter(
        (d) => Number(d.stage) >= 3 && d.status !== "Perdu" && d.status !== "Abandonné",
      ).length,
    },
    feedback: anonymizedFeedback(visits).slice(0, 20),
    appointments: ((rdv.data ?? []) as Row[]).map((a) => ({
      date: String(a.starts_at),
      kind: String(a.kind),
      place: "",
    })),
    diagnostics: ddt.data?.[0]
      ? {
          status: String(ddt.data[0].status),
          dpe: String(ddt.data[0].dpe_class ?? ""),
          date: ddt.data[0].done_on ? String(ddt.data[0].done_on) : null,
        }
      : null,
  };
}
