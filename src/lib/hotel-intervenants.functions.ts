import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin, hashToken, requireOwner, siteOrigin } from "./team.server";

/**
 * Intervenants de l'établissement (ménage, maintenance, jardin, linge, accueil), salariés ou prestataires indépendants :
 * une fiche courte, puis un lien d'invitation qui ouvre l'espace « Ménages & accueil » (jamais les prix ni la comptabilité).
 * Réservé au dirigeant ; l'accès est vérifié avant toute lecture par le client service.
 */
export const TRADES = ["Ménage", "Maintenance & bricolage", "Jardin & piscine", "Blanchisserie", "Accueil & conciergerie", "Petit-déjeuner & cuisine", "Autre"] as const;
const STAFF_PERMISSION = "immo_collab";
const owner = async (context: { supabase: unknown; userId: string }, companyId: string) => {
  await requireOwner(context.supabase as SupabaseClient, context.userId, companyId);
  return admin();
};

type W = { id: string; display_name: string; trade: string; phone: string; email: string; notes: string; status: string; user_id: string | null; created_at: string };

export const listIntervenants = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId);
    const [w, inv] = await Promise.all([
      svc.from("external_workers").select("id,display_name,trade,phone,email,notes,status,user_id,created_at").eq("company_id", data.companyId).order("display_name"),
      svc.from("company_invitations").select("worker_id").eq("company_id", data.companyId).not("worker_id", "is", null).is("used_at", null).gt("expires_at", new Date().toISOString()),
    ]);
    if (w.error) throw new Error("Intervenants indisponibles.");
    const pending = new Set(((inv.data ?? []) as Array<{ worker_id: string }>).map((i) => i.worker_id));
    return ((w.data ?? []) as W[]).map((x) => ({ ...x, access: (x.user_id ? "actif" : pending.has(x.id) ? "invite" : "aucun") as "actif" | "invite" | "aucun" }));
  });

export const saveIntervenant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    companyId: z.string().uuid(), id: z.string().uuid().optional(),
    name: z.string().trim().min(1, "Indiquez un nom.").max(200), trade: z.enum(TRADES),
    phone: z.string().trim().max(40).default(""), email: z.string().trim().max(200).refine((e) => e === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e), "E-mail invalide.").default(""),
    notes: z.string().trim().max(2000).default(""),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId);
    const row = { display_name: data.name, trade: data.trade, phone: data.phone, email: data.email, notes: data.notes };
    if (data.id) {
      const u = await svc.from("external_workers").update(row).eq("id", data.id).eq("company_id", data.companyId).select("id");
      if (u.error || !u.data?.length) throw new Error("Fiche non enregistrée.");
      return { id: data.id };
    }
    const c = await svc.from("external_workers").insert({ ...row, company_id: data.companyId, kind: "extra", project_ids: [] }).select("id").single();
    if (c.error) throw new Error("Fiche non créée.");
    return { id: (c.data as { id: string }).id };
  });

/** Lien d'invitation valable 7 jours, à usage unique ; envoyé aussi par e-mail si l'intervenant en a un et si l'envoi est configuré. */
export const inviteIntervenant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), workerId: z.string().uuid(), sendEmail: z.boolean().default(false) }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId);
    const w = await svc.from("external_workers").select("id,display_name,email,status,user_id").eq("id", data.workerId).eq("company_id", data.companyId).maybeSingle();
    const row = w.data as { id: string; display_name: string; email: string; status: string; user_id: string | null } | null;
    if (!row) throw new Error("Fiche introuvable.");
    if (row.status !== "actif") throw new Error("Cette fiche est archivée.");
    if (row.user_id) throw new Error("Cette personne a déjà un accès.");
    const { randomBytes } = await import("node:crypto");
    const token = randomBytes(32).toString("base64url");
    await svc.from("company_invitations").delete().eq("company_id", data.companyId).eq("worker_id", data.workerId).is("used_at", null);
    const saved = await svc.from("company_invitations").insert({ company_id: data.companyId, worker_id: data.workerId, token_hash: await hashToken(token), permissions: [STAFF_PERMISSION], created_by: context.userId });
    if (saved.error) throw new Error("Invitation non créée.");
    const link = `${siteOrigin()}/rejoindre?token=${token}`;
    let emailed = false, emailError = "";
    if (data.sendEmail) {
      if (!row.email) emailError = "Pas d'e-mail dans la fiche.";
      else {
        try {
          const [{ sendEmail }, co] = await Promise.all([import("./email.server"), svc.from("companies").select("name").eq("id", data.companyId).maybeSingle()]);
          const name = (co.data as { name: string } | null)?.name ?? "Votre établissement";
          await sendEmail({ to: row.email, subject: `${name} · votre accès à l'espace équipe`, fromName: name, text: `Bonjour ${row.display_name},\n\n${name} vous donne accès à son espace équipe : vos ménages et interventions, les arrivées et les départs. Vous n'y voyez ni les prix ni la comptabilité.\n\nPour créer votre accès (lien valable 7 jours, à usage unique) :\n${link}\n\nPar la suite, connectez-vous sur ${siteOrigin()}/mon-espace\n\n${name}` });
          emailed = true;
        } catch (e) { emailError = e instanceof Error ? e.message : "Envoi impossible."; }
      }
    }
    return { link, emailed, emailError };
  });

/** Coupe l'accès : l'intervenant ne peut plus se connecter à l'espace équipe. La fiche est conservée. */
export const revokeIntervenant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), workerId: z.string().uuid(), archive: z.boolean().default(false) }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId);
    const w = await svc.from("external_workers").select("user_id").eq("id", data.workerId).eq("company_id", data.companyId).maybeSingle();
    if (!w.data) throw new Error("Fiche introuvable.");
    const userId = (w.data as { user_id: string | null }).user_id;
    await svc.from("company_invitations").delete().eq("company_id", data.companyId).eq("worker_id", data.workerId).is("used_at", null);
    if (userId) {
      await svc.from("company_members").delete().eq("company_id", data.companyId).eq("user_id", userId).eq("role", "external");
      await svc.from("company_members").delete().eq("company_id", data.companyId).eq("user_id", userId).eq("role", "employee").contains("permissions", [STAFF_PERMISSION]);
      await svc.from("external_workers").update({ user_id: null }).eq("id", data.workerId).eq("company_id", data.companyId);
    }
    if (data.archive) await svc.from("external_workers").update({ status: "archive" }).eq("id", data.workerId).eq("company_id", data.companyId);
    return { ok: true };
  });

/** Pannes et problèmes signalés par l'équipe (vue du dirigeant). */
export const listIssues = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const [i, u] = await Promise.all([
      db.from("hotel_issues").select("id,unit_id,title,details,priority,status,reported_by,resolved_by,created_at").eq("company_id", data.companyId).order("created_at", { ascending: false }).limit(60),
      db.from("hotel_units").select("id,name").eq("company_id", data.companyId),
    ]);
    const names = new Map(((u.data ?? []) as Array<{ id: string; name: string }>).map((x) => [x.id, x.name]));
    return ((i.data ?? []) as Array<{ id: string; unit_id: string | null; title: string; details: string; priority: string; status: string; reported_by: string; resolved_by: string; created_at: string }>).map((x) => ({ ...x, unit: x.unit_id ? names.get(x.unit_id) ?? "" : "" }));
  });

export const setIssueOwner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), id: z.string().uuid(), status: z.enum(["Ouvert", "En cours", "Résolu"]) }).parse(v))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const r = await db.from("hotel_issues").update({ status: data.status, resolved_by: data.status === "Résolu" ? "Direction" : "", resolved_at: data.status === "Résolu" ? new Date().toISOString() : null }).eq("company_id", data.companyId).eq("id", data.id);
    if (r.error) throw new Error("Statut non modifié.");
    return { ok: true };
  });
