import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hashPortalToken, portalTokenSchema } from "./client-portal";
import type { ImmoDb } from "./immo-persist";
import {
  OWNER_DEFAULT_PRICE_CENTS,
  nextPaidUntil,
  ownerYearlyFeeCents,
  ownerAccessOpen,
  ownerProfilesMonthlyCents,
} from "./owner-pricing";

type Db = SupabaseClient;
const DAY = 86_400_000;
const password = z.string().min(10, "10 caractères minimum").max(72);
const admin = async () =>
  (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as Db;
const rls = (c: { supabase: unknown }) => c.supabase as Db;

async function agencyAccess(context: { supabase: unknown }, companyId: string) {
  const r = await rls(context).rpc("can_access_company", {
    _company: companyId,
    _resource: "immo",
  });
  if (r.error || r.data !== true) throw new Error("Accès refusé.");
}

/* ───────────── Côté agence ───────────── */

/** L'agence invite un propriétaire : lien à usage unique (7 jours) pour créer son mot de passe. Ensuite l'accès n'a plus de date de fin. */
/**
 * Protection de LENK OS : une agence qui laisse impayée depuis plus de 14 jours la facture de ses profils propriétaires
 * ne peut plus inviter ni réactiver de profils tant qu'elle n'a pas régularisé. Si Stripe est injoignable, on ne bloque pas.
 */
async function assertInvoicesPaid(db: Db, companyId: string) {
  const { isAgencySuspended } = await import("./owner-protection.server");
  if (await isAgencySuspended(db, companyId))
    throw new Error(
      "Votre agence est suspendue pour facture LENK OS impayée : réglez-la pour rouvrir les profils propriétaires.",
    );
  const old = new Date(Date.now() - 14 * DAY).toISOString();
  const runs = (
    await db
      .from("immo_owner_billing_runs")
      .select("period,invoice_id,status")
      .eq("company_id", companyId)
      .not("invoice_id", "is", null)
      .neq("status", "payee")
      .lt("created_at", old)
  ).data as { period: string; invoice_id: string; status: string }[] | null;
  if (!runs?.length) return;
  const { getInvoiceStatus } = await import("./stripe.server");
  for (const r of runs) {
    const st = await getInvoiceStatus(r.invoice_id).catch(() => null);
    if (!st) continue;
    if (st.status === "paid" || st.status === "void") {
      await db
        .from("immo_owner_billing_runs")
        .update({ status: "payee" })
        .eq("company_id", companyId)
        .eq("period", r.period);
      continue;
    }
    if (st.status === "open" || st.status === "uncollectible")
      throw new Error(
        `Facture LENK OS de ${r.period.slice(0, 7)} impayée depuis plus de 14 jours : réglez-la pour inviter ou réactiver des profils propriétaires.`,
      );
  }
}

export const inviteOwner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        ownerName: z.string().trim().min(1).max(200),
        origin: z.string().url().max(200),
        send: z.boolean().default(true),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await agencyAccess(context, data.companyId);
    await assertInvoicesPaid(await admin(), data.companyId);
    const props = await rls(context)
      .from("immo_properties")
      .select("owner_email")
      .eq("company_id", data.companyId)
      .eq("owner_name", data.ownerName);
    const email = String(
      ((props.data ?? []) as { owner_email: string | null }[]).find((p) =>
        p.owner_email?.includes("@"),
      )?.owner_email ?? "",
    )
      .trim()
      .toLowerCase();
    if (!email)
      throw new Error(
        "Renseignez d'abord l'e-mail du propriétaire dans la fiche de son bien (« Biens gérés » → Modifier) : il sert d'identifiant de connexion.",
      );
    const db = await admin();
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const { logOwnerAccess } = await import("./owner-protection.server");
    await logOwnerAccess(db, {
      companyId: data.companyId,
      ownerName: data.ownerName,
      action: "invitation",
      actorId: context.userId,
      detail: { email },
    });
    const ins = await db.from("immo_owner_invites").insert({
      company_id: data.companyId,
      owner_name: data.ownerName,
      owner_email: email,
      token_hash: await hashPortalToken(token),
      expires_at: new Date(Date.now() + 7 * DAY).toISOString(),
    });
    if (ins.error) throw new Error("Invitation non créée.");
    const link = `${data.origin.replace(/\/+$/, "")}/espace-proprietaire?invite=${token}`;
    let emailed = false;
    if (data.send) {
      try {
        const co = (
          await db.from("companies").select("name,email").eq("id", data.companyId).maybeSingle()
        ).data as { name: string; email: string | null } | null;
        const { sendEmail } = await import("./email.server");
        const { buttonEmail } = await import("./email-button.server");
        const mail = buttonEmail({
          greeting: `Bonjour ${data.ownerName},`,
          paragraphs: [
            `${co?.name ?? "Votre agence"} vous ouvre votre espace propriétaire : vos biens en gestion, vos loyers, les interventions et devis à valider, vos comptes rendus de gestion et vos documents.`,
          ],
          buttonLabel: "Accéder à mon espace propriétaire",
          url: link,
          note: "Ce lien est valable 7 jours : il vous permet de créer votre mot de passe. Ensuite, vous vous connecterez avec cette adresse e-mail et votre mot de passe, sans limite de durée.",
          signature: co?.name ?? "",
        });
        await sendEmail({
          to: email,
          subject: `${co?.name ?? "Votre agence"} : accédez à votre espace propriétaire`,
          text: mail.text,
          html: mail.html,
          replyTo: co?.email || undefined,
          fromName: co?.name,
        });
        emailed = true;
      } catch {
        /* envoi non configuré : le lien reste à transmettre à la main */
      }
    }
    return { link, email, emailed };
  });

/** Comptes propriétaires actifs ou révoqués pour un propriétaire de l'agence. */
export const listOwnerAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({ companyId: z.string().uuid(), ownerName: z.string().trim().min(1).max(200) })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await agencyAccess(context, data.companyId);
    const db = await admin();
    const a = await db
      .from("immo_owner_accounts")
      .select("user_id,revoked_at,created_at,paid_until,payment_claimed_at")
      .eq("company_id", data.companyId)
      .eq("owner_name", data.ownerName);
    const rows = (a.data ?? []) as {
      user_id: string;
      revoked_at: string | null;
      created_at: string;
      paid_until: string | null;
      payment_claimed_at: string | null;
    }[];
    return Promise.all(
      rows.map(async (r) => ({
        userId: r.user_id,
        email: String((await db.auth.admin.getUserById(r.user_id)).data.user?.email ?? ""),
        revokedAt: r.revoked_at,
        createdAt: r.created_at,
        paidUntil: r.paid_until,
        claimed: Boolean(r.payment_claimed_at),
      })),
    );
  });

/** Coupe ou rétablit l'accès d'un propriétaire (seule fin d'accès : décision de l'agence). */
export const setOwnerAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        ownerName: z.string().trim().min(1).max(200),
        userId: z.string().uuid(),
        revoked: z.boolean(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await agencyAccess(context, data.companyId);
    const db = await admin();
    if (!data.revoked) await assertInvoicesPaid(db, data.companyId);
    const r = await db
      .from("immo_owner_accounts")
      .update({ revoked_at: data.revoked ? new Date().toISOString() : null })
      .eq("company_id", data.companyId)
      .eq("owner_name", data.ownerName)
      .eq("user_id", data.userId);
    if (r.error) throw new Error("Accès non modifié.");
    const { logOwnerAccess } = await import("./owner-protection.server");
    await logOwnerAccess(db, {
      companyId: data.companyId,
      ownerName: data.ownerName,
      action: data.revoked ? "coupure" : "reactivation",
      actorId: context.userId,
    });
    return { ok: true };
  });

/* ───────────── Côté propriétaire ───────────── */

async function claim(db: Db, token: string) {
  const hash = await hashPortalToken(portalTokenSchema.parse(token));
  const r = await db
    .from("immo_owner_invites")
    .update({ used_at: new Date().toISOString() })
    .eq("token_hash", hash)
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("id,company_id,owner_name,owner_email")
    .maybeSingle();
  const inv = r.data as {
    id: string;
    company_id: string;
    owner_name: string;
    owner_email: string;
  } | null;
  if (!inv)
    throw new Error(
      "Invitation invalide, déjà utilisée ou expirée. Demandez-en une nouvelle à votre agence.",
    );
  return {
    inv,
    email: inv.owner_email.trim().toLowerCase(),
    release: () => db.from("immo_owner_invites").update({ used_at: null }).eq("id", inv.id),
  };
}

export const acceptOwnerInvite = createServerFn({ method: "POST" })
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
    const link = await db.from("immo_owner_accounts").insert({
      company_id: inv.company_id,
      owner_name: inv.owner_name,
      user_id: created.data.user.id,
    });
    if (link.error) {
      await release();
      throw new Error("Compte non rattaché, réessayez.");
    }
    const { logOwnerAccess } = await import("./owner-protection.server");
    await logOwnerAccess(db, {
      companyId: inv.company_id,
      ownerName: inv.owner_name,
      action: "compte_cree",
      actorId: created.data.user.id,
    });
    return { status: "created" as const, email };
  });

/** Un propriétaire déjà inscrit (même e-mail) rattache une nouvelle agence à son compte. */
export const claimOwnerInvite = createServerFn({ method: "POST" })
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
    const link = await db
      .from("immo_owner_accounts")
      .insert({ company_id: inv.company_id, owner_name: inv.owner_name, user_id: context.userId });
    if (link.error && link.error.code !== "23505") {
      await release();
      throw new Error("Compte non rattaché, réessayez.");
    }
    return { ok: true };
  });

type Account = {
  company_id: string;
  owner_name: string;
  paid_until: string | null;
  payment_claimed_at: string | null;
};
async function billingOf(db: Db, companyId: string) {
  const b = (
    await db
      .from("immo_owner_billing")
      .select("payment_url,price_cents,stripe_account_id,stripe_charges_enabled")
      .eq("company_id", companyId)
      .maybeSingle()
  ).data as {
    payment_url: string;
    price_cents: number;
    stripe_account_id: string | null;
    stripe_charges_enabled: boolean;
  } | null;
  return {
    paymentUrl: String(b?.payment_url ?? ""),
    priceCents: Number(b?.price_cents ?? OWNER_DEFAULT_PRICE_CENTS),
    stripeAccount: b?.stripe_account_id ?? null,
    online: Boolean(b?.stripe_account_id && b?.stripe_charges_enabled),
  };
}
async function myAccounts(db: Db, userId: string) {
  const a = await db
    .from("immo_owner_accounts")
    .select("company_id,owner_name,paid_until,payment_claimed_at")
    .eq("user_id", userId)
    .is("revoked_at", null);
  return (a.data ?? []) as Account[];
}
/** Compte actif ET réglé (ou gratuit) : sinon aucune donnée ni action. */
async function ownAccount(db: Db, userId: string, companyId: string, ownerName: string) {
  const m = (await myAccounts(db, userId)).find(
    (x) => x.company_id === companyId && x.owner_name === ownerName,
  );
  if (!m) throw new Error("Accès retiré ou introuvable : contactez votre agence.");
  const { priceCents } = await billingOf(db, companyId);
  if (!ownerAccessOpen(priceCents, m.paid_until))
    throw new Error("Accès à régler : ouvrez la page de paiement de votre agence.");
  const { isAgencySuspended, SUSPENDED_MESSAGE } = await import("./owner-protection.server");
  if (await isAgencySuspended(db, companyId)) throw new Error(SUSPENDED_MESSAGE);
}

export const getOwnerSpaces = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const db = await admin();
    const { ownerSpaceData } = await import("./immo-owner-space.server");
    const today = new Date().toISOString();
    type Space = Awaited<ReturnType<typeof ownerSpaceData>>;
    type Locked = {
      paymentUrl: string;
      online: boolean;
      priceCents: number;
      claimed: boolean;
      expired: boolean;
      suspended?: boolean;
    };
    const out: ((Partial<Space> & {
      companyId: string;
      ownerName: string;
      agency: { name: string; email: string; phone: string; address: string };
    }) & { locked: Locked | null })[] = [];
    for (const m of await myAccounts(db, context.userId)) {
      const co = (
        await db
          .from("companies")
          .select("name,email,phone,address")
          .eq("id", m.company_id)
          .single()
      ).data as {
        name: string;
        email: string | null;
        phone: string | null;
        address: string | null;
      } | null;
      const agency = {
        name: String(co?.name ?? ""),
        email: String(co?.email ?? ""),
        phone: String(co?.phone ?? ""),
        address: String(co?.address ?? ""),
      };
      const bill = await billingOf(db, m.company_id);
      const { isAgencySuspended } = await import("./owner-protection.server");
      if (await isAgencySuspended(db, m.company_id)) {
        out.push({
          companyId: m.company_id,
          ownerName: m.owner_name,
          agency,
          locked: {
            paymentUrl: "",
            online: false,
            priceCents: bill.priceCents,
            claimed: false,
            expired: false,
            suspended: true,
          },
        });
        continue;
      }
      if (!ownerAccessOpen(bill.priceCents, m.paid_until)) {
        out.push({
          companyId: m.company_id,
          ownerName: m.owner_name,
          agency,
          locked: {
            paymentUrl: bill.paymentUrl,
            online: bill.online,
            priceCents: bill.priceCents,
            claimed: Boolean(m.payment_claimed_at),
            expired: m.paid_until !== null,
          },
        });
        continue;
      }
      out.push({
        companyId: m.company_id,
        ownerName: m.owner_name,
        agency,
        locked: null,
        ...(await ownerSpaceData(db as unknown as ImmoDb, m.company_id, m.owner_name, today)),
      });
    }
    return out;
  });

export const decideMyQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        ownerName: z.string().max(200),
        ticketId: z.string().uuid(),
        decision: z.enum(["accepte", "refuse"]),
        comment: z.string().trim().max(500).optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const db = await admin();
    await ownAccount(db, context.userId, data.companyId, data.ownerName);
    const { decideQuote } = await import("./immo-owner-actions.server");
    return decideQuote(db, data.companyId, data.ownerName, data);
  });

export const getMyOwnerDocUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        ownerName: z.string().max(200),
        id: z.string().uuid(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const db = await admin();
    await ownAccount(db, context.userId, data.companyId, data.ownerName);
    const { ownerDocUrl } = await import("./immo-owner-actions.server");
    return ownerDocUrl(db, data.companyId, data.ownerName, data);
  });

/** Le propriétaire indique avoir réglé : l'agence est prévenue et confirme l'encaissement. */
export const claimOwnerPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: z.string().uuid(), ownerName: z.string().max(200) }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const db = await admin();
    const m = (await myAccounts(db, context.userId)).find(
      (x) => x.company_id === data.companyId && x.owner_name === data.ownerName,
    );
    if (!m) throw new Error("Accès introuvable : contactez votre agence.");
    await db
      .from("immo_owner_accounts")
      .update({ payment_claimed_at: new Date().toISOString() })
      .eq("user_id", context.userId)
      .eq("company_id", data.companyId)
      .eq("owner_name", data.ownerName);
    await db.from("owner_alerts").upsert(
      {
        company_id: data.companyId,
        kind: "immo_owner_paiement",
        ref_id: context.userId,
        level: String(Date.now()).slice(0, 8),
        title: `Paiement espace propriétaire à confirmer : ${data.ownerName}`,
        message:
          "Le propriétaire indique avoir réglé son accès. Vérifiez l'encaissement puis confirmez dans Biens gérés → Espace propriétaire.",
      },
      { onConflict: "kind,ref_id,level", ignoreDuplicates: true },
    );
    return { ok: true };
  });

/** Réglages de l'agence : lien de paiement et tarif annuel, plus le nombre de profils actifs et leur coût LENK OS. */
export const getOwnerBilling = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await agencyAccess(context, data.companyId);
    const db = await admin();
    const b = await billingOf(db, data.companyId);
    const acc = (
      await db
        .from("immo_owner_accounts")
        .select("paid_until,revoked_at")
        .eq("company_id", data.companyId)
    ).data as { paid_until: string | null; revoked_at: string | null }[] | null;
    const active = (acc ?? []).filter(
      (a) => !a.revoked_at && ownerAccessOpen(b.priceCents, a.paid_until),
    ).length;
    return {
      paymentUrl: b.paymentUrl,
      priceCents: b.priceCents,
      stripeAccount: Boolean(b.stripeAccount),
      online: b.online,
      activeProfiles: active,
      monthlyCostCents: ownerProfilesMonthlyCents(active),
    };
  });

export const saveOwnerBilling = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        paymentUrl: z.union([z.literal(""), z.string().url().startsWith("https://").max(500)]),
        priceCents: z.number().int().min(0).max(100000),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await agencyAccess(context, data.companyId);
    const r = await rls(context).from("immo_owner_billing").upsert(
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

/** L'agence confirme l'encaissement : accès ouvert pour un an (renouvelable). */
export const confirmOwnerPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        ownerName: z.string().trim().min(1).max(200),
        userId: z.string().uuid(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await agencyAccess(context, data.companyId);
    const db = await admin();
    const cur = (
      await db
        .from("immo_owner_accounts")
        .select("paid_until")
        .eq("company_id", data.companyId)
        .eq("owner_name", data.ownerName)
        .eq("user_id", data.userId)
        .maybeSingle()
    ).data as { paid_until: string | null } | null;
    if (!cur) throw new Error("Compte introuvable.");
    const r = await db
      .from("immo_owner_accounts")
      .update({
        paid_until: nextPaidUntil(cur.paid_until),
        payment_claimed_at: null,
        paid_via: "manuel",
      })
      .eq("company_id", data.companyId)
      .eq("owner_name", data.ownerName)
      .eq("user_id", data.userId);
    if (r.error) throw new Error("Paiement non enregistré.");
    const { logOwnerAccess } = await import("./owner-protection.server");
    await logOwnerAccess(db, {
      companyId: data.companyId,
      ownerName: data.ownerName,
      action: "paiement_manuel",
      actorId: context.userId,
    });
    return { ok: true };
  });

/** L'agence relie (ou complète) son compte Stripe : le paiement des propriétaires arrive alors directement chez elle et l'accès s'ouvre tout seul. */
export const startOwnerStripeConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: z.string().uuid(), origin: z.string().url().max(200) }).parse(v),
  )
  .handler(async ({ data, context }) => {
    await agencyAccess(context, data.companyId);
    const db = await admin();
    const { createAgencyConnectAccount, createAgencyAccountLink } = await import("./stripe.server");
    const b = await billingOf(db, data.companyId);
    let account = b.stripeAccount;
    if (!account) {
      const co = (await db.from("companies").select("name,email").eq("id", data.companyId).single())
        .data as { name: string; email: string } | null;
      account = (
        await createAgencyConnectAccount({
          companyId: data.companyId,
          email: String(co?.email ?? ""),
          name: String(co?.name ?? ""),
        })
      ).id;
      const saved = await db.from("immo_owner_billing").upsert(
        {
          company_id: data.companyId,
          payment_url: b.paymentUrl,
          price_cents: b.priceCents,
          stripe_account_id: account,
          stripe_charges_enabled: false,
        },
        { onConflict: "company_id" },
      );
      if (saved.error) throw new Error("Compte de paiement non enregistré.");
    }
    const link = await createAgencyAccountLink({
      account,
      origin: data.origin.replace(/\/+$/, ""),
    });
    return { url: link.url };
  });

/** Relit l'état du compte Stripe de l'agence (au retour de l'ouverture du compte). */
export const refreshOwnerStripe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await agencyAccess(context, data.companyId);
    const db = await admin();
    const b = await billingOf(db, data.companyId);
    if (!b.stripeAccount) return { online: false };
    const { getConnectAccountStatus } = await import("./stripe.server");
    const st = await getConnectAccountStatus(b.stripeAccount);
    await db
      .from("immo_owner_billing")
      .update({ stripe_charges_enabled: st.chargesEnabled })
      .eq("company_id", data.companyId);
    return { online: st.chargesEnabled };
  });

/** Le propriétaire paie en ligne : session de paiement créée sur le compte Stripe de l'agence, avec la part de LENK OS prélevée automatiquement. */
export const startOwnerCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        ownerName: z.string().max(200),
        origin: z.string().url().max(200),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const db = await admin();
    const m = (await myAccounts(db, context.userId)).find(
      (x) => x.company_id === data.companyId && x.owner_name === data.ownerName,
    );
    if (!m) throw new Error("Accès introuvable : contactez votre agence.");
    const b = await billingOf(db, data.companyId);
    if (!b.online || !b.stripeAccount || b.priceCents < 50)
      throw new Error("Paiement en ligne indisponible : utilisez le lien de votre agence.");
    const me = await db.auth.admin.getUserById(context.userId);
    const co = (await db.from("companies").select("name").eq("id", data.companyId).single())
      .data as { name: string } | null;
    const all = (
      await db
        .from("immo_owner_accounts")
        .select("paid_until,revoked_at")
        .eq("company_id", data.companyId)
    ).data as { paid_until: string | null; revoked_at: string | null }[] | null;
    const active = (all ?? []).filter(
      (a) => !a.revoked_at && ownerAccessOpen(b.priceCents, a.paid_until),
    ).length;
    const { createOwnerAccessCheckout } = await import("./stripe.server");
    const s = await createOwnerAccessCheckout({
      account: b.stripeAccount,
      companyId: data.companyId,
      ownerName: data.ownerName,
      userId: context.userId,
      email: String(me.data.user?.email ?? ""),
      amountCents: b.priceCents,
      feeCents: ownerYearlyFeeCents(active, b.priceCents),
      agencyName: String(co?.name ?? "Agence"),
      origin: data.origin.replace(/\/+$/, ""),
    });
    return { url: s.url };
  });
