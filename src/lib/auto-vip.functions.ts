import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hashPortalToken, paymentUrlSchema, portalTokenSchema } from "./client-portal";
import { nextPaidUntil, ownerAccessOpen, ownerProfilesMonthlyCents } from "./owner-pricing";
import type { AutoRow } from "./auto";
import {
  AUTO_VIP_KINDS,
  AUTO_VIP_LABEL,
  AUTO_VIP_PITCH,
  buyerBalance,
  buyerSteps,
  depositorSteps,
  fleetAlerts,
  listingTotals,
  type AutoVipKind,
} from "./auto-vip";

/**
 * Espaces VIP du négoce automobile (acquéreurs, déposants, clients gestion de parc).
 * Invitation à usage unique (7 jours) → compte e-mail + mot de passe. Payant comme en Immo :
 * le client règle le négoce par le lien de paiement du négoce, le négoce confirme, l'accès est ouvert un an ;
 * LENK OS facture le négoce chaque mois par profil actif (tâche planifiée « profils »).
 */
type Db = SupabaseClient;
const DAY = 86_400_000;
const password = z.string().min(10, "10 caractères minimum").max(72);
const admin = async () =>
  (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as Db;
const rls = (c: { supabase: unknown }) => c.supabase as Db;

async function dealerAccess(context: { supabase: unknown }, companyId: string) {
  const r = await rls(context).rpc("can_access_company", {
    _company: companyId,
    _resource: "immo",
  });
  if (r.error || r.data !== true) throw new Error("Accès refusé.");
}

const REF_TABLE: Record<AutoVipKind, string> = {
  acquereur: "auto_sales",
  deposant: "auto_consignments",
  flotte: "auto_parties",
};

async function billing(db: Db, companyId: string) {
  const b = (
    await db
      .from("auto_vip_billing")
      .select("payment_url,price_cents")
      .eq("company_id", companyId)
      .maybeSingle()
  ).data as { payment_url: string; price_cents: number } | null;
  return { paymentUrl: String(b?.payment_url ?? ""), priceCents: b?.price_cents ?? 4900 };
}

async function log(
  db: Db,
  e: Parameters<typeof import("./owner-protection.server").logOwnerAccess>[1],
) {
  try {
    const { logOwnerAccess } = await import("./owner-protection.server");
    await logOwnerAccess(db, e);
  } catch {
    /* le journal ne doit jamais bloquer l'action */
  }
}

/* ───────────── Côté négoce ───────────── */

export const inviteAutoClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        kind: z.enum(AUTO_VIP_KINDS),
        refId: z.string().uuid(),
        clientName: z.string().trim().min(1).max(200),
        email: z.string().trim().toLowerCase().email().max(200),
        origin: z.string().url().max(200),
        send: z.boolean().default(true),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await dealerAccess(context, data.companyId);
    const db = await admin();
    const ref = await db
      .from(REF_TABLE[data.kind])
      .select("id")
      .eq("company_id", data.companyId)
      .eq("id", data.refId)
      .maybeSingle();
    if (!ref.data) throw new Error("Dossier introuvable dans ce négoce.");
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const ins = await db.from("auto_client_invites").insert({
      company_id: data.companyId,
      kind: data.kind,
      ref_id: data.refId,
      client_name: data.clientName,
      client_email: data.email,
      token_hash: await hashPortalToken(token),
      expires_at: new Date(Date.now() + 7 * DAY).toISOString(),
    });
    if (ins.error) throw new Error("Invitation non créée.");
    await log(db, {
      companyId: data.companyId,
      ownerName: data.clientName,
      action: `invitation_${data.kind}`,
      actorId: context.userId,
      detail: { email: data.email, espace: "auto" },
    });
    const link = `${data.origin.replace(/\/+$/, "")}/espace-client?invite=${token}`;
    let emailed = false;
    if (data.send) {
      try {
        const co = (
          await db.from("companies").select("name,email").eq("id", data.companyId).maybeSingle()
        ).data as { name: string; email: string | null } | null;
        const { sendEmail } = await import("./email.server");
        const { buttonEmail } = await import("./email-button.server");
        const mail = buttonEmail({
          greeting: `Bonjour ${data.clientName},`,
          paragraphs: [
            `${co?.name ?? "Votre négociant"} vous ouvre votre espace privé : ${AUTO_VIP_PITCH[data.kind]}.`,
          ],
          buttonLabel: "Accéder à mon espace",
          url: link,
          note: "Ce lien est valable 7 jours : il vous permet de créer votre mot de passe. Ensuite, vous vous connecterez avec cette adresse e-mail et votre mot de passe.",
          signature: co?.name ?? "",
        });
        await sendEmail({
          to: data.email,
          subject: `${co?.name ?? "Votre négociant"} : accédez à votre espace`,
          text: mail.text,
          html: mail.html,
          replyTo: co?.email || undefined,
          fromName: co?.name,
        });
        emailed = true;
      } catch {
        emailed = false;
      }
    }
    return { link, emailed, email: data.email };
  });

export type AutoClientAccess = {
  id: string;
  kind: AutoVipKind;
  ref_id: string;
  client_name: string;
  revoked_at: string | null;
  paid_until: string | null;
  payment_claimed_at: string | null;
  created_at: string;
  open: boolean;
};

export const listAutoClientAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await dealerAccess(context, data.companyId);
    const db = await admin();
    const [r, b] = await Promise.all([
      db
        .from("auto_client_accounts")
        .select("id,kind,ref_id,client_name,revoked_at,paid_until,payment_claimed_at,created_at")
        .eq("company_id", data.companyId)
        .order("created_at", { ascending: false }),
      billing(db, data.companyId),
    ]);
    const rows = ((r.data ?? []) as Omit<AutoClientAccess, "open">[]).map((a) => ({
      ...a,
      open: !a.revoked_at && ownerAccessOpen(b.priceCents, a.paid_until),
    }));
    const active = rows.filter((a) => a.open).length;
    return {
      accounts: rows as AutoClientAccess[],
      billing: b,
      active,
      monthlyCents: ownerProfilesMonthlyCents(active),
    };
  });

export const setAutoClientAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({ companyId: z.string().uuid(), id: z.string().uuid(), revoked: z.boolean() })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await dealerAccess(context, data.companyId);
    const db = await admin();
    const r = await db
      .from("auto_client_accounts")
      .update({ revoked_at: data.revoked ? new Date().toISOString() : null })
      .eq("company_id", data.companyId)
      .eq("id", data.id)
      .select("client_name,kind")
      .maybeSingle();
    if (r.error || !r.data) throw new Error("Accès non modifié.");
    await log(db, {
      companyId: data.companyId,
      ownerName: (r.data as { client_name: string }).client_name,
      action: data.revoked ? "coupure" : "reactivation",
      actorId: context.userId,
      detail: { kind: (r.data as { kind: string }).kind, espace: "auto" },
    });
    return { ok: true };
  });

/** Le négoce confirme avoir reçu le paiement du client : accès ouvert un an (ajouté à la période en cours). */
export const confirmAutoClientPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: z.string().uuid(), id: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    await dealerAccess(context, data.companyId);
    const db = await admin();
    const cur = (
      await db
        .from("auto_client_accounts")
        .select("paid_until,client_name")
        .eq("company_id", data.companyId)
        .eq("id", data.id)
        .maybeSingle()
    ).data as { paid_until: string | null; client_name: string } | null;
    if (!cur) throw new Error("Compte introuvable.");
    const paidUntil = nextPaidUntil(cur.paid_until);
    const r = await db
      .from("auto_client_accounts")
      .update({ paid_until: paidUntil, payment_claimed_at: null, paid_via: "manuel" })
      .eq("company_id", data.companyId)
      .eq("id", data.id);
    if (r.error) throw new Error("Paiement non enregistré.");
    await log(db, {
      companyId: data.companyId,
      ownerName: cur.client_name,
      action: "paiement_confirme",
      actorId: context.userId,
      detail: { paidUntil, espace: "auto" },
    });
    return { paidUntil };
  });

export const saveAutoVipBilling = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        paymentUrl: paymentUrlSchema,
        priceCents: z.number().int().min(0).max(100000),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const r = await rls(context).from("auto_vip_billing").upsert(
      {
        company_id: data.companyId,
        payment_url: data.paymentUrl,
        price_cents: data.priceCents,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "company_id" },
    );
    if (r.error) throw new Error("Réglages non enregistrés.");
    return { ok: true };
  });

type SaleOpt = {
  id: string;
  ref: string | null;
  buyer_id: string | null;
  buyer_name: string | null;
  status: string | null;
};
type DepOpt = {
  id: string;
  ref: string | null;
  depositor_id: string | null;
  depositor_name: string | null;
  status: string | null;
};

/** Dossiers que le négoce peut ouvrir en espace VIP (pour le choix à l'invitation). */
export const listAutoVipTargets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const db = rls(context);
    const [sales, deps, parties, fleet] = await Promise.all([
      db
        .from("auto_sales")
        .select("id,ref,buyer_id,buyer_name,status,vehicle_id")
        .eq("company_id", data.companyId)
        .neq("status", "Annulée")
        .order("sold_on", { ascending: false })
        .limit(300),
      db
        .from("auto_consignments")
        .select("id,ref,depositor_id,depositor_name,status")
        .eq("company_id", data.companyId)
        .order("signed_on", { ascending: false })
        .limit(300),
      db.from("auto_parties").select("id,name,email").eq("company_id", data.companyId).limit(2000),
      db.from("auto_fleet").select("client_id").eq("company_id", data.companyId).limit(5000),
    ]);
    const P = (parties.data ?? []) as { id: string; name: string; email: string }[];
    const email = (id: unknown) => P.find((p) => p.id === id)?.email ?? "";
    const fleetClients = new Set(
      ((fleet.data ?? []) as { client_id: string | null }[])
        .map((f) => f.client_id)
        .filter(Boolean),
    );
    const opt = (kind: AutoVipKind, id: string, label: string, name: string, mail: string) => ({
      kind,
      id,
      label,
      name,
      email: mail,
    });
    return [
      ...((sales.data ?? []) as SaleOpt[]).map((s) =>
        opt(
          "acquereur",
          s.id,
          `${s.ref} · ${s.buyer_name || "acquéreur"} · ${s.status}`,
          s.buyer_name ?? "",
          email(s.buyer_id),
        ),
      ),
      ...((deps.data ?? []) as DepOpt[]).map((d) =>
        opt(
          "deposant",
          d.id,
          `${d.ref} · ${d.depositor_name || "déposant"} · ${d.status}`,
          d.depositor_name ?? "",
          email(d.depositor_id),
        ),
      ),
      ...P.filter((p) => fleetClients.has(p.id)).map((p) =>
        opt("flotte", p.id, `${p.name} · parc géré`, p.name, p.email),
      ),
    ];
  });

/* ───────────── Côté client ───────────── */

async function claim(db: Db, token: string) {
  const hash = await hashPortalToken(portalTokenSchema.parse(token));
  const r = await db
    .from("auto_client_invites")
    .update({ used_at: new Date().toISOString() })
    .eq("token_hash", hash)
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("id,company_id,kind,ref_id,client_name,client_email")
    .maybeSingle();
  const inv = r.data as {
    id: string;
    company_id: string;
    kind: AutoVipKind;
    ref_id: string;
    client_name: string;
    client_email: string;
  } | null;
  if (!inv)
    throw new Error(
      "Invitation invalide, déjà utilisée ou expirée. Demandez-en une nouvelle à votre négociant.",
    );
  return {
    inv,
    email: inv.client_email.trim().toLowerCase(),
    release: () => db.from("auto_client_invites").update({ used_at: null }).eq("id", inv.id),
  };
}

const accountRow = (
  inv: { company_id: string; kind: string; ref_id: string; client_name: string },
  userId: string,
) => ({
  user_id: userId,
  company_id: inv.company_id,
  kind: inv.kind,
  ref_id: inv.ref_id,
  client_name: inv.client_name,
});

export const acceptAutoClientInvite = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => z.object({ token: portalTokenSchema, password }).parse(v))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const db = await admin();
    const { inv, email, release } = await claim(db, data.token);
    const created = await db.auth.admin.createUser({
      email,
      password: data.password,
      email_confirm: true,
    });
    if (created.error || !created.data.user) {
      await release();
      if (/already|registered|exists/i.test(created.error?.message ?? ""))
        return { status: "exists" as const, email };
      throw new Error("Compte non créé, réessayez.");
    }
    const link = await db
      .from("auto_client_accounts")
      .insert(accountRow(inv, created.data.user.id));
    if (link.error) {
      await release();
      throw new Error("Compte non rattaché, réessayez.");
    }
    await log(db, {
      companyId: inv.company_id,
      ownerName: inv.client_name,
      action: "compte_cree",
      actorId: created.data.user.id,
      detail: { kind: inv.kind, espace: "auto" },
    });
    return { status: "created" as const, email };
  });

/** Un client déjà inscrit (même e-mail) rattache un nouveau dossier à son compte. */
export const claimAutoClientInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ token: portalTokenSchema }).parse(v))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const { inv, email, release } = await claim(db, data.token);
    const me = await db.auth.admin.getUserById(context.userId);
    if (!email || String(me.data.user?.email ?? "").toLowerCase() !== email) {
      await release();
      throw new Error("Cette invitation est destinée à une autre adresse e-mail.");
    }
    const link = await db.from("auto_client_accounts").insert(accountRow(inv, context.userId));
    if (link.error && link.error.code !== "23505") {
      await release();
      throw new Error("Compte non rattaché, réessayez.");
    }
    return { ok: true };
  });

type Account = {
  id: string;
  company_id: string;
  kind: AutoVipKind;
  ref_id: string;
  client_name: string;
  paid_until: string | null;
  payment_claimed_at: string | null;
};

const day = (v: unknown) => (v ? String(v).slice(0, 10) : null);
const num = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(v) || 0);
const vehicleCard = (v: AutoRow | null | undefined) =>
  v
    ? {
        label: [v.make, v.model].filter(Boolean).join(" ") || "Votre véhicule",
        version: String(v.version ?? ""),
        plate: String(v.plate ?? ""),
        firstRegistration: day(v.first_registration),
        mileage: v.mileage === null || v.mileage === undefined ? null : num(v.mileage),
        energy: String(v.energy ?? ""),
        gearbox: String(v.gearbox ?? ""),
      }
    : null;

async function agencyOf(db: Db, companyId: string) {
  const [co, st] = await Promise.all([
    db.from("companies").select("name,address,phone,email").eq("id", companyId).maybeSingle(),
    db
      .from("auto_settings")
      .select("trade_name,showroom_address")
      .eq("company_id", companyId)
      .maybeSingle(),
  ]);
  const c = (co.data ?? {}) as Record<string, string | null>,
    s = (st.data ?? {}) as Record<string, string | null>;
  return {
    name: s["trade_name"] || c["name"] || "Votre négociant",
    address: s["showroom_address"] || c["address"] || "",
    phone: c["phone"] ?? "",
    email: c["email"] ?? "",
  };
}

const rowsOf = async (q: PromiseLike<{ data: unknown }>) => ((await q).data ?? []) as AutoRow[];
const oneOf = async (q: PromiseLike<{ data: unknown }>) =>
  ((await q).data ?? null) as AutoRow | null;

/** Lecture d'un espace : uniquement ce qui concerne ce client, jamais de données d'autres clients. */
async function readSpace(db: Db, a: Account) {
  const agency = await agencyOf(db, a.company_id);
  const base = {
    accountId: a.id,
    kind: a.kind,
    label: AUTO_VIP_LABEL[a.kind],
    clientName: a.client_name,
    agency,
  };
  const co = a.company_id;
  if (a.kind === "acquereur") {
    const sale = await oneOf(
      db.from("auto_sales").select("*").eq("company_id", co).eq("id", a.ref_id).maybeSingle(),
    );
    if (!sale) throw new Error("dossier supprimé");
    const [vehicle, siv, warranties] = await Promise.all([
      oneOf(
        db
          .from("auto_vehicles")
          .select("*")
          .eq("company_id", co)
          .eq("id", sale.vehicle_id)
          .maybeSingle(),
      ),
      rowsOf(
        db
          .from("auto_siv")
          .select("kind,status,done_on,due_on")
          .eq("company_id", co)
          .eq("vehicle_id", sale.vehicle_id),
      ),
      rowsOf(
        db
          .from("auto_warranties")
          .select("kind,starts_on,ends_on,status")
          .eq("company_id", co)
          .eq("vehicle_id", sale.vehicle_id)
          .order("starts_on", { ascending: false }),
      ),
    ]);
    const w = warranties[0];
    return {
      ...base,
      kind: "acquereur" as const,
      vehicle: vehicleCard(vehicle),
      sale: {
        ref: String(sale.ref ?? ""),
        type: String(sale.op_type ?? ""),
        status: String(sale.status ?? ""),
        date: day(sale.sold_on),
        total: num(sale.total_ttc),
        deposit: num(sale.deposit),
        balance: buyerBalance(sale),
        canInvoice: sale.op_type !== "Bon de commande",
      },
      steps: buyerSteps(sale, siv, vehicle ?? undefined),
      registration: siv
        .filter((d) => !/achat/i.test(String(d.kind ?? "")))
        .map((d) => ({
          kind: String(d.kind ?? ""),
          status: String(d.status ?? ""),
          doneOn: day(d.done_on),
        })),
      warranty: w
        ? { kind: String(w.kind ?? ""), endsOn: day(w.ends_on), status: String(w.status ?? "") }
        : null,
    };
  }
  if (a.kind === "deposant") {
    const dep = await oneOf(
      db
        .from("auto_consignments")
        .select("*")
        .eq("company_id", co)
        .eq("id", a.ref_id)
        .maybeSingle(),
    );
    if (!dep) throw new Error("dossier supprimé");
    const vid = dep.vehicle_id ?? "00000000-0000-0000-0000-000000000000";
    const [vehicle, listings, drives] = await Promise.all([
      oneOf(db.from("auto_vehicles").select("*").eq("company_id", co).eq("id", vid).maybeSingle()),
      rowsOf(
        db
          .from("auto_listings")
          .select("platform,status,price,url,views,contacts,published_on")
          .eq("company_id", co)
          .eq("vehicle_id", vid),
      ),
      rowsOf(
        db
          .from("auto_test_drives")
          .select("driven_on,outcome")
          .eq("company_id", co)
          .eq("vehicle_id", vid)
          .order("driven_on", { ascending: false }),
      ),
    ]);
    return {
      ...base,
      kind: "deposant" as const,
      vehicle: vehicleCard(vehicle),
      consignment: {
        ref: String(dep.ref ?? ""),
        signedOn: day(dep.signed_on),
        endsOn: day(dep.ends_on),
        netPrice: num(dep.net_price),
        askingPrice: vehicle?.asking_price ? num(vehicle.asking_price) : null,
        status: String(dep.status ?? ""),
        paidOn: day(dep.paid_on),
      },
      steps: depositorSteps(dep, listings, drives),
      totals: listingTotals(listings),
      listings: listings.map((l) => ({
        platform: String(l.platform ?? ""),
        status: String(l.status ?? ""),
        price: l.price ? num(l.price) : null,
        url: /^https:\/\//.test(String(l.url ?? "")) ? String(l.url) : "",
        views: num(l.views),
        contacts: num(l.contacts),
      })),
      // Essais : dates et issue seulement, jamais l'identité des personnes.
      testDrives: drives
        .filter((t) => t.outcome !== "Annulé")
        .map((t) => ({ date: day(t.driven_on), outcome: String(t.outcome ?? "") })),
    };
  }
  const party = await oneOf(
    db.from("auto_parties").select("id,name").eq("company_id", co).eq("id", a.ref_id).maybeSingle(),
  );
  if (!party) throw new Error("dossier supprimé");
  const [fleet, mandates] = await Promise.all([
    rowsOf(
      db
        .from("auto_fleet")
        .select("*")
        .eq("company_id", co)
        .eq("client_id", a.ref_id)
        .order("plate"),
    ),
    rowsOf(
      db
        .from("auto_mandates")
        .select("ref,kind,vehicle_wanted,status,ends_on,budget")
        .eq("company_id", co)
        .eq("client_id", a.ref_id),
    ),
  ]);
  return {
    ...base,
    kind: "flotte" as const,
    vehicles: fleet.map((f) => ({
      label: [f.make, f.model].filter(Boolean).join(" "),
      plate: String(f.plate ?? ""),
      driver: String(f.driver ?? ""),
      contract: String(f.contract ?? ""),
      status: String(f.status ?? ""),
      mileage: f.mileage === null || f.mileage === undefined ? null : num(f.mileage),
      nextService: day(f.next_service_on),
      nextCt: day(f.next_ct_on),
      insuranceEnds: day(f.insurance_ends_on),
      contractEnds: day(f.contract_ends_on),
    })),
    alerts: fleetAlerts(fleet),
    mandates: mandates.map((m) => ({
      ref: String(m.ref ?? ""),
      kind: String(m.kind ?? ""),
      wanted: String(m.vehicle_wanted ?? ""),
      status: String(m.status ?? ""),
      endsOn: day(m.ends_on),
    })),
  };
}

export type AutoClientSpace = Awaited<ReturnType<typeof readSpace>>;
export type AutoClientLocked = {
  locked: true;
  accountId: string;
  label: string;
  clientName: string;
  agency: Awaited<ReturnType<typeof agencyOf>>;
  priceCents: number;
  paymentUrl: string;
  claimed: boolean;
  expired: boolean;
};

async function myAccounts(db: Db, userId: string) {
  return ((
    await db
      .from("auto_client_accounts")
      .select("id,company_id,kind,ref_id,client_name,paid_until,payment_claimed_at")
      .eq("user_id", userId)
      .is("revoked_at", null)
  ).data ?? []) as Account[];
}

export const getAutoClientSpaces = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const db = await admin();
    const out: (AutoClientSpace | AutoClientLocked)[] = [];
    for (const a of await myAccounts(db, context.userId)) {
      try {
        const bill = await billing(db, a.company_id);
        if (!ownerAccessOpen(bill.priceCents, a.paid_until)) {
          out.push({
            locked: true,
            accountId: a.id,
            label: AUTO_VIP_LABEL[a.kind],
            clientName: a.client_name,
            agency: await agencyOf(db, a.company_id),
            priceCents: bill.priceCents,
            paymentUrl: bill.paymentUrl,
            claimed: Boolean(a.payment_claimed_at),
            expired: a.paid_until !== null,
          });
          continue;
        }
        out.push(await readSpace(db, a));
      } catch {
        /* dossier supprimé : on n'affiche pas cet espace */
      }
    }
    return out;
  });

/** Le client indique avoir payé par le lien du négoce : le négoce est prévenu et confirme dans son écran. */
export const claimAutoClientPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ accountId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const r = await db
      .from("auto_client_accounts")
      .update({ payment_claimed_at: new Date().toISOString() })
      .eq("id", data.accountId)
      .eq("user_id", context.userId)
      .is("revoked_at", null)
      .select("company_id,client_name")
      .maybeSingle();
    if (r.error || !r.data) throw new Error("Espace introuvable.");
    const a = r.data as { company_id: string; client_name: string };
    await log(db, {
      companyId: a.company_id,
      ownerName: a.client_name,
      action: "paiement_declare",
      actorId: context.userId,
      detail: { espace: "auto" },
    });
    return { ok: true };
  });

/** Bon de commande ou facture de l'acquéreur, en PDF (base64). */
export const getMyAutoSalePdf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ accountId: z.string().uuid(), kind: z.enum(["commande", "facture"]) }).parse(v),
  )
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const db = await admin();
    const a = (await myAccounts(db, context.userId)).find((x) => x.id === data.accountId);
    if (!a || a.kind !== "acquereur") throw new Error("Document introuvable.");
    const bill = await billing(db, a.company_id);
    if (!ownerAccessOpen(bill.priceCents, a.paid_until)) throw new Error("Espace non activé.");
    const co = a.company_id;
    const sale = await oneOf(
      db.from("auto_sales").select("*").eq("company_id", co).eq("id", a.ref_id).maybeSingle(),
    );
    if (!sale) throw new Error("Document introuvable.");
    if (data.kind === "facture" && sale.op_type === "Bon de commande")
      throw new Error("La facture n'est pas encore émise.");
    const [company, vehicle, buyer, { readAutoSettings }, { buildAutoSalePdf }] = await Promise.all(
      [
        db.from("companies").select("*").eq("id", co).maybeSingle(),
        oneOf(
          db
            .from("auto_vehicles")
            .select("*")
            .eq("company_id", co)
            .eq("id", sale.vehicle_id)
            .maybeSingle(),
        ),
        sale.buyer_id
          ? oneOf(
              db
                .from("auto_parties")
                .select("*")
                .eq("company_id", co)
                .eq("id", sale.buyer_id)
                .maybeSingle(),
            )
          : Promise.resolve(null),
        import("./auto-persist"),
        import("./auto-pdf"),
      ],
    );
    if (!company.data) throw new Error("Document introuvable.");
    const settings = await readAutoSettings(db as never, co);
    const bytes = await buildAutoSalePdf({
      kind: data.kind,
      company: company.data as never,
      settings,
      sale,
      vehicle: vehicle ?? undefined,
      buyer: buyer ?? undefined,
    });
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000)
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return {
      name: `${data.kind === "facture" ? "Facture" : "Bon-de-commande"}-${String(sale.ref || "VO")}.pdf`,
      base64: btoa(bin),
    };
  });
