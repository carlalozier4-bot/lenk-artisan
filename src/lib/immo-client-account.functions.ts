import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hashPortalToken, portalTokenSchema } from "./client-portal";
import type { ImmoDb } from "./immo-persist";

/**
 * Espaces avec compte pour les vendeurs, bailleurs et acquéreurs : e-mail + mot de passe créés à la première ouverture
 * (invitation à usage unique, 7 jours), puis accès sans limite de durée tant que l'agence ne le coupe pas.
 */
type Db = SupabaseClient;
const DAY = 86_400_000;
const KINDS = ["vendeur", "bailleur", "acquereur"] as const;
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

/** L'agence invite un client (vendeur, bailleur ou acquéreur) à créer son espace. */
export const inviteClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        kind: z.enum(KINDS),
        refId: z.string().uuid(),
        clientName: z.string().trim().min(1).max(200),
        email: z.string().trim().toLowerCase().email().max(200),
        origin: z.string().url().max(200),
        send: z.boolean().default(true),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await agencyAccess(context, data.companyId);
    const db = await admin();
    // Le dossier doit appartenir à l'agence : mandat (vendeur, bailleur) ou affaire (acquéreur).
    const ref = await db
      .from(data.kind === "acquereur" ? "immo_opportunities" : "immo_mandates")
      .select("id")
      .eq("company_id", data.companyId)
      .eq("id", data.refId)
      .maybeSingle();
    if (!ref.data) throw new Error("Dossier introuvable dans cette agence.");
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const ins = await db.from("immo_client_invites").insert({
      company_id: data.companyId,
      kind: data.kind,
      ref_id: data.refId,
      client_name: data.clientName,
      client_email: data.email,
      token_hash: await hashPortalToken(token),
      expires_at: new Date(Date.now() + 7 * DAY).toISOString(),
    });
    if (ins.error) throw new Error("Invitation non créée.");
    const { logOwnerAccess } = await import("./owner-protection.server");
    await logOwnerAccess(db, {
      companyId: data.companyId,
      ownerName: data.clientName,
      action: `invitation_${data.kind}`,
      actorId: context.userId,
      detail: { email: data.email },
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
        const what =
          data.kind === "acquereur"
            ? "le suivi de votre recherche et de votre dossier d'achat"
            : data.kind === "bailleur"
              ? "le suivi de la mise en location de votre bien"
              : "le suivi de la vente de votre bien : visites, retours anonymisés et offres";
        const mail = buttonEmail({
          greeting: `Bonjour ${data.clientName},`,
          paragraphs: [`${co?.name ?? "Votre agence"} vous ouvre votre espace privé : ${what}.`],
          buttonLabel: "Accéder à mon espace",
          url: link,
          note: "Ce lien est valable 7 jours : il vous permet de créer votre mot de passe. Ensuite, vous vous connecterez avec cette adresse e-mail et votre mot de passe, sans limite de durée.",
          signature: co?.name ?? "",
        });
        await sendEmail({
          to: data.email,
          subject: `${co?.name ?? "Votre agence"} : accédez à votre espace`,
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

/** Comptes clients de l'agence (vendeurs, bailleurs, acquéreurs) avec leur état. */
export const listClientAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await agencyAccess(context, data.companyId);
    const db = await admin();
    const r = await db
      .from("immo_client_accounts")
      .select("id,kind,client_name,revoked_at,created_at")
      .eq("company_id", data.companyId)
      .order("created_at", { ascending: false });
    return (r.data ?? []) as {
      id: string;
      kind: (typeof KINDS)[number];
      client_name: string;
      revoked_at: string | null;
      created_at: string;
    }[];
  });

export const setClientAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({ companyId: z.string().uuid(), id: z.string().uuid(), revoked: z.boolean() })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await agencyAccess(context, data.companyId);
    const db = await admin();
    const r = await db
      .from("immo_client_accounts")
      .update({ revoked_at: data.revoked ? new Date().toISOString() : null })
      .eq("company_id", data.companyId)
      .eq("id", data.id)
      .select("client_name,kind")
      .maybeSingle();
    if (r.error || !r.data) throw new Error("Accès non modifié.");
    const { logOwnerAccess } = await import("./owner-protection.server");
    await logOwnerAccess(db, {
      companyId: data.companyId,
      ownerName: (r.data as { client_name: string }).client_name,
      action: data.revoked ? "coupure" : "reactivation",
      actorId: context.userId,
      detail: { kind: (r.data as { kind: string }).kind },
    });
    return { ok: true };
  });

/* ───────────── Côté client ───────────── */

async function claim(db: Db, token: string) {
  const hash = await hashPortalToken(portalTokenSchema.parse(token));
  const r = await db
    .from("immo_client_invites")
    .update({ used_at: new Date().toISOString() })
    .eq("token_hash", hash)
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("id,company_id,kind,ref_id,client_name,client_email")
    .maybeSingle();
  const inv = r.data as {
    id: string;
    company_id: string;
    kind: string;
    ref_id: string;
    client_name: string;
    client_email: string;
  } | null;
  if (!inv)
    throw new Error(
      "Invitation invalide, déjà utilisée ou expirée. Demandez-en une nouvelle à votre agence.",
    );
  return {
    inv,
    email: inv.client_email.trim().toLowerCase(),
    release: () => db.from("immo_client_invites").update({ used_at: null }).eq("id", inv.id),
  };
}

export const acceptClientInvite = createServerFn({ method: "POST" })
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
    const link = await db.from("immo_client_accounts").insert({
      user_id: created.data.user.id,
      company_id: inv.company_id,
      kind: inv.kind,
      ref_id: inv.ref_id,
      client_name: inv.client_name,
    });
    if (link.error) {
      await release();
      throw new Error("Compte non rattaché, réessayez.");
    }
    const { logOwnerAccess } = await import("./owner-protection.server");
    await logOwnerAccess(db, {
      companyId: inv.company_id,
      ownerName: inv.client_name,
      action: "compte_cree",
      actorId: created.data.user.id,
      detail: { kind: inv.kind },
    });
    return { status: "created" as const, email };
  });

/** Un client déjà inscrit (même e-mail) rattache un nouveau dossier à son compte. */
export const claimClientInvite = createServerFn({ method: "POST" })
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
    const link = await db.from("immo_client_accounts").insert({
      user_id: context.userId,
      company_id: inv.company_id,
      kind: inv.kind,
      ref_id: inv.ref_id,
      client_name: inv.client_name,
    });
    if (link.error && link.error.code !== "23505") {
      await release();
      throw new Error("Compte non rattaché, réessayez.");
    }
    return { ok: true };
  });

/** Tous les espaces (dossiers) reliés au compte connecté. */
export const getClientSpaces = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const db = await admin();
    const { vipFromLink } = await import("./immo-vip.server");
    const accs = (
      await db
        .from("immo_client_accounts")
        .select("id,company_id,kind,ref_id,client_name")
        .eq("user_id", context.userId)
        .is("revoked_at", null)
    ).data as
      | {
          id: string;
          company_id: string;
          kind: (typeof KINDS)[number];
          ref_id: string;
          client_name: string;
        }[]
      | null;
    const out = [];
    for (const a of accs ?? []) {
      try {
        out.push(
          await vipFromLink(db as unknown as ImmoDb, {
            company_id: a.company_id,
            kind: a.kind,
            client_name: a.client_name,
            expires_at: new Date(Date.now() + DAY).toISOString(),
            ...(a.kind === "acquereur" ? { opportunity_id: a.ref_id } : { mandate_id: a.ref_id }),
          }),
        );
      } catch {
        /* dossier supprimé : on n'affiche pas cet espace */
      }
    }
    return out;
  });
