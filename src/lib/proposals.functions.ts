import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin, myMembership, requireOwner, resolveActor, routeProposal } from "./team.server";
import { canSee, decide } from "./validation";

const clientFields = z.object({
  name: z.string().trim().min(1, "Nom obligatoire").max(200),
  firstName: z.string().trim().max(200).default(""),
  clientType: z.enum(["particulier", "professionnel", "public"]).default("particulier"),
  phone: z.string().trim().max(40).default(""),
  email: z.string().trim().max(200).default(""),
  address: z.string().trim().max(300).default(""),
  city: z.string().trim().max(120).default(""),
  siret: z.string().trim().max(20).default(""),
  notes: z.string().trim().max(1000).default(""),
});

type Proposal = { id: string; company_id: string; proposed_by: string; reviewer_user_id: string | null; first_by: string | null; first_by_name: string; first_at: string | null; first_note: string; proposed_by_name: string; name: string; first_name: string; client_type: string; phone: string; email: string; address: string; city: string; siret: string; notes: string; status: string; source?: string; transcript?: string; decision_note: string; created_at: string };
const view = (r: Proposal) => ({ id: r.id, by: r.proposed_by_name, name: r.name, firstName: r.first_name, clientType: r.client_type, phone: r.phone, email: r.email, address: r.address, city: r.city, siret: r.siret, notes: r.notes, source: r.source ?? 'manual', transcript: r.transcript ?? '', status: r.status, firstBy: r.first_by_name, firstAt: r.first_at, firstNote: r.first_note, decisionNote: r.decision_note, createdAt: r.created_at });

/** Un salarié propose un nouveau client : rien n'entre dans le fichier clients avant validation. */
export const proposeClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => clientFields.parse(v))
  .handler(async ({ data, context }) => {
    const m = await myMembership(context.userId, "clients_propose");
    if (!m) throw new Error("Droit de proposer des clients non accordé.");
    const pending = await m.svc.from("client_proposals").select("id", { count: "exact", head: true }).eq("company_id", m.companyId).eq("proposed_by", context.userId).in("status", ["pending_manager", "pending_final"]);
    if ((pending.count ?? 0) >= 20) throw new Error("Trop de demandes en attente : attendez leur validation.");
    const route = await routeProposal(m.svc, m.companyId, m.employee?.id);
    const saved = await m.svc.from("client_proposals").insert({ status: route.status, reviewer_user_id: route.reviewer_user_id, company_id: m.companyId, proposed_by: context.userId, proposed_by_name: m.employee?.name ?? "", name: data.name, first_name: data.firstName, client_type: data.clientType, phone: data.phone, email: data.email, address: data.address, city: data.city, siret: data.siret, notes: data.notes });
    if (saved.error) throw new Error("Demande non enregistrée.");
    return { ok: true };
  });

/** Mes propres demandes (état : en attente, validée, refusée). */
export const listMyProposals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const svc = await admin();
    const r = await svc.from("client_proposals").select("*").eq("proposed_by", context.userId).order("created_at", { ascending: false }).limit(30);
    return ((r.data ?? []) as Proposal[]).map(view);
  });

/** Demandes à traiter : celles de son équipe (responsable), ou celles transmises à la direction (dirigeant, DRH/DG). */
export const listPendingProposals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid().optional() }).parse(v ?? {}))
  .handler(async ({ data, context }) => {
    const a = await resolveActor(context.userId, data.companyId, context.supabase as unknown as SupabaseClient);
    const svc = await admin();
    const r = await svc.from("client_proposals").select("*").eq("company_id", a.companyId).in("status", ["pending_manager", "pending_final"]).order("created_at");
    return ((r.data ?? []) as Proposal[]).filter((p) => canSee(a, p)).map(view);
  });

/** Responsable : « transmettre » à la direction. Direction : valider (le client entre dans le fichier) ou refuser. */
export const decideProposal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid().optional(), id: z.string().uuid(), approve: z.boolean(), note: z.string().trim().max(300).default("") }).parse(v))
  .handler(async ({ data, context }) => {
    const a = await resolveActor(context.userId, data.companyId, context.supabase as unknown as SupabaseClient);
    const svc = await admin();
    const found = await svc.from("client_proposals").select("*").eq("id", data.id).eq("company_id", a.companyId).maybeSingle();
    const p = found.data as Proposal | null;
    if (!p) throw new Error("Demande introuvable.");
    const outcome = decide(a, { ...p, source: p.source ?? "manual" }, data.approve, data.note);
    const now = new Date().toISOString();
    if (outcome === "forward") {
      const done = await svc.from("client_proposals").update({ status: "pending_final", first_by: context.userId, first_by_name: a.name, first_at: now, first_note: data.note }).eq("id", data.id).eq("status", "pending_manager").select("id");
      if (done.error || !done.data?.length) throw new Error("Décision non enregistrée.");
      return { ok: true, outcome };
    }
    let clientId: string | null = null;
    if (outcome === "approve") {
      const created = await svc.from("clients").insert({ company_id: a.companyId, name: p.name, first_name: p.first_name, client_type: p.client_type, phone: p.phone, email: p.email, address: p.address, city: p.city, siret: p.siret, notes: p.notes }).select("id").single();
      if (created.error) throw new Error("Client non créé.");
      clientId = (created.data as { id: string }).id;
    }
    const done = await svc.from("client_proposals").update({ status: outcome === "approve" ? "approved" : "rejected", decided_by: context.userId, decided_at: now, decision_note: data.note, client_id: clientId }).eq("id", data.id).eq("status", p.status).select("id");
    if (done.error || !done.data?.length) {
      if (clientId) await svc.from("clients").delete().eq("id", clientId);
      throw new Error("Décision non enregistrée.");
    }
    return { ok: true, outcome };
  });

/** Le dirigeant n'a pas besoin de ce contrôle côté salarié, mais on le garde pour l'écran dirigeant. */
export const countPendingProposals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await requireOwner(context.supabase as unknown as SupabaseClient, context.userId, data.companyId);
    const svc = await admin();
    const r = await svc.from("client_proposals").select("id", { count: "exact", head: true }).eq("company_id", data.companyId).eq("status", "pending_final");
    return r.count ?? 0;
  });
