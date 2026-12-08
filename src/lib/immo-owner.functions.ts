import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hashPortalToken, portalTokenSchema } from "./client-portal";

type Db = SupabaseClient;
const admin = async () =>
  (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as Db;

/** Lien propriétaire valide (non révoqué, non expiré) : renvoie l'agence et le nom du propriétaire. */
async function ownerLink(db: Db, token: string) {
  const hash = await hashPortalToken(token);
  const { data: link } = await db
    .from("immo_vip_links")
    .select("company_id,kind,owner_name,revoked_at,expires_at")
    .eq("token_hash", hash)
    .maybeSingle();
  const l = link as {
    company_id: string;
    kind: string;
    owner_name: string | null;
    revoked_at: string | null;
    expires_at: string;
  } | null;
  if (
    !l ||
    l.revoked_at ||
    new Date(l.expires_at).getTime() < Date.now() ||
    l.kind !== "proprietaire"
  )
    throw new Error("Lien invalide, expiré ou révoqué. Demandez un nouveau lien à votre agence.");
  return { companyId: l.company_id, owner: String(l.owner_name ?? "") };
}

/** L'agence soumet un devis de travaux à l'accord du propriétaire (visible dans son espace). */
export const requestOwnerQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        id: z.string().uuid(),
        amount: z.number().positive().max(1_000_000),
        label: z.string().trim().min(2).max(300),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const r = await (context.supabase as Db)
      .from("immo_tickets")
      .update({
        quote_amount: data.amount,
        quote_label: data.label,
        owner_decision: "en_attente",
        owner_comment: "",
        owner_decided_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("company_id", data.companyId)
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (r.error || !r.data) throw new Error("Devis non enregistré.");
    return { ok: true };
  });

/** Le propriétaire (lien VIP historique) accepte ou refuse un devis. */
export const decideOwnerQuote = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) =>
    z
      .object({
        token: portalTokenSchema,
        ticketId: z.string().uuid(),
        decision: z.enum(["accepte", "refuse"]),
        comment: z.string().trim().max(500).optional(),
      })
      .parse(v),
  )
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const db = await admin();
    const { companyId, owner } = await ownerLink(db, data.token);
    const { decideQuote } = await import("./immo-owner-actions.server");
    return decideQuote(db, companyId, owner, data);
  });

/** Lien de téléchargement d'un document (lien VIP historique). */
export const getOwnerDocUrl = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) =>
    z.object({ token: portalTokenSchema, id: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const db = await admin();
    const { companyId, owner } = await ownerLink(db, data.token);
    const { ownerDocUrl } = await import("./immo-owner-actions.server");
    return ownerDocUrl(db, companyId, owner, data);
  });
