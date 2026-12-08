import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hashPortalToken, portalTokenSchema } from "./client-portal";
import { ACTIVE_MANDATE_STATUSES, type Row } from "./immo";
import {
  VIP_DEFAULT_MONTHS,
  anonymizedFeedback,
  buyerChecklist,
  buyerSteps,
  sellerSteps,
  stageLabel,
  type VipKind,
} from "./immo-vip";
import type { ImmoDb } from "./immo-persist";

const db = (context: { supabase: unknown }) => context.supabase as ImmoDb;
const newToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)))
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("");

/** Liens VIP de l'agence (sans jeton : seul son empreinte est stockée). */
export const listVipLinks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const r = await db(context)
      .from("immo_vip_links")
      .select(
        "id,kind,mandate_id,opportunity_id,lease_id,owner_name,client_name,message,expires_at,revoked_at,last_seen_at,created_at",
      )
      .eq("company_id", data.companyId)
      .order("created_at", { ascending: false });
    if (r.error) throw new Error(r.error.message);
    return (r.data ?? []) as Row[];
  });

export const createVipLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        kind: z.enum(["vendeur", "bailleur", "acquereur", "locataire", "proprietaire"]),
        leaseId: z.string().uuid().optional(),
        ownerName: z.string().trim().max(200).optional(),
        preview: z.boolean().default(false),
        mandateId: z.string().uuid().optional(),
        opportunityId: z.string().uuid().optional(),
        clientName: z.string().trim().min(1, "Nom du client obligatoire").max(160),
        message: z.string().trim().max(2000).default(""),
        months: z.number().int().min(1).max(24).default(VIP_DEFAULT_MONTHS),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    if (data.kind === "acquereur") {
      if (!data.opportunityId) throw new Error("Choisissez l'affaire de l'acquéreur.");
      const { data: o } = await s
        .from("immo_opportunities")
        .select("id")
        .eq("company_id", data.companyId)
        .eq("id", data.opportunityId)
        .maybeSingle();
      if (!o) throw new Error("Affaire introuvable.");
    } else if (data.kind === "locataire") {
      if (!data.leaseId) throw new Error("Choisissez le bail du locataire.");
      const { data: l } = await s
        .from("immo_leases")
        .select("id")
        .eq("company_id", data.companyId)
        .eq("id", data.leaseId)
        .maybeSingle();
      if (!l) throw new Error("Bail introuvable.");
    } else if (data.kind === "proprietaire") {
      if (!data.ownerName) throw new Error("Choisissez le propriétaire.");
      const { data: p } = await s
        .from("immo_properties")
        .select("id")
        .eq("company_id", data.companyId)
        .eq("owner_name", data.ownerName)
        .limit(1);
      if (!p?.length) throw new Error("Propriétaire introuvable parmi vos biens gérés.");
    } else {
      if (!data.mandateId) throw new Error("Choisissez le mandat.");
      const { data: m } = await s
        .from("immo_mandates")
        .select("id")
        .eq("company_id", data.companyId)
        .eq("id", data.mandateId)
        .maybeSingle();
      if (!m) throw new Error("Mandat introuvable.");
    }
    const token = newToken(),
      expires = new Date(
        Date.now() + (data.preview ? 7 : data.months * 30.5) * 86_400_000,
      ).toISOString();
    const r = await s
      .from("immo_vip_links")
      .insert({
        company_id: data.companyId,
        kind: data.kind,
        mandate_id: data.kind === "vendeur" || data.kind === "bailleur" ? data.mandateId : null,
        opportunity_id: data.kind === "acquereur" ? data.opportunityId : null,
        lease_id: data.kind === "locataire" ? data.leaseId : null,
        owner_name: data.kind === "proprietaire" ? data.ownerName : null,
        client_name: data.preview ? `${data.clientName} (aperçu test)` : data.clientName,
        message: data.message,
        token_hash: await hashPortalToken(token),
        expires_at: expires,
      })
      .select("id")
      .single();
    if (r.error) throw new Error(r.error.message);
    return { id: String(r.data.id), token, expires };
  });

export const updateVipLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        id: z.string().uuid(),
        message: z.string().trim().max(2000).optional(),
        revoke: z.boolean().optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const patch: { message?: string; revoked_at?: string } = {};
    if (data.message !== undefined) patch.message = data.message;
    if (data.revoke) patch.revoked_at = new Date().toISOString();
    const r = await db(context)
      .from("immo_vip_links")
      .update(patch)
      .eq("company_id", data.companyId)
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (r.error) throw new Error(r.error.message);
    if (!r.data) throw new Error("Lien introuvable.");
    return { ok: true };
  });

/** Lecture publique d'un espace VIP par son jeton (aucun compte requis). Données strictement limitées au dossier. */
export const readImmoVip = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => z.object({ token: portalTokenSchema }).parse(v))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const s = supabaseAdmin as unknown as ImmoDb;
    const hash = await hashPortalToken(data.token);
    const { data: link } = await s
      .from("immo_vip_links")
      .select("*")
      .eq("token_hash", hash)
      .maybeSingle();
    if (!link || link.revoked_at || new Date(String(link.expires_at)).getTime() < Date.now())
      throw new Error("Lien invalide, expiré ou révoqué. Demandez un nouveau lien à votre agence.");
    // Capacité vérifiée ci-dessus : lectures limitées à l'entreprise et au dossier du lien.
    const { vipFromLink } = await import("./immo-vip.server");
    return vipFromLink(s, link as unknown as import("./immo-vip.server").VipLinkLike);
  });

/** Envoie par e-mail le lien d'un espace VIP (bouton cliquable). Le lien n'existe qu'à la création : le jeton est revérifié. */
export const emailVipLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        token: portalTokenSchema,
        to: z.string().trim().email().max(200),
        origin: z.string().url().max(200),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    // Lecture avec les droits de l'utilisateur : seul un membre de l'agence retrouve ce lien.
    const r = await db(context)
      .from("immo_vip_links")
      .select("id,kind,client_name,message,revoked_at,expires_at")
      .eq("company_id", data.companyId)
      .eq("token_hash", await hashPortalToken(data.token))
      .maybeSingle();
    const l = r.data as {
      kind: VipKind;
      client_name: string;
      message: string | null;
      revoked_at: string | null;
      expires_at: string;
    } | null;
    if (!l || l.revoked_at || new Date(l.expires_at).getTime() < Date.now())
      throw new Error("Lien introuvable, révoqué ou expiré.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const co = (
      await (supabaseAdmin as unknown as ImmoDb)
        .from("companies")
        .select("name,email")
        .eq("id", data.companyId)
        .maybeSingle()
    ).data as { name: string; email: string | null } | null;
    const name = String(l.client_name).replace(/\s*\(aperçu test\)\s*$/, "");
    const { sendEmail } = await import("./email.server");
    const { buttonEmail } = await import("./email-button.server");
    const url = `${data.origin.replace(/\/+$/, "")}/suivi#${data.token}`;
    const what =
      l.kind === "proprietaire"
        ? "vos biens en gestion, vos loyers, les interventions et devis à valider, vos comptes rendus et vos documents"
        : "l'avancement de votre dossier";
    const mail = buttonEmail({
      greeting: `Bonjour ${name},`,
      paragraphs: [
        `${co?.name ?? "Votre agence"} vous ouvre un espace privé pour suivre ${what}.`,
        ...(l.message ? [String(l.message)] : []),
      ],
      buttonLabel: VIP_BUTTON[l.kind] ?? "Accéder à mon espace",
      url,
      note: "Ce lien est personnel : ne le transmettez pas. Il n'y a rien à installer ni de mot de passe à créer.",
      signature: co?.name ?? "",
    });
    await sendEmail({
      to: data.to,
      subject: `${co?.name ?? "Votre agence"} : votre espace de suivi`,
      text: mail.text,
      html: mail.html,
      replyTo: co?.email || undefined,
      fromName: co?.name,
    });
    return { ok: true };
  });

const VIP_BUTTON: Partial<Record<VipKind, string>> = {
  proprietaire: "Accéder à mon espace propriétaire",
  vendeur: "Suivre ma vente",
  bailleur: "Suivre mon bien",
  acquereur: "Suivre mon dossier",
};
