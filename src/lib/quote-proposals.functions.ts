import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin, myMembership, resolveActor, routeProposal } from "./team.server";
import { canSee, decide } from "./validation";

const lineSchema = z.object({
  name: z.string().trim().min(1, "Désignation obligatoire").max(200),
  unit: z.string().trim().max(12).default("u"),
  quantity: z.number().positive("Quantité > 0").max(1_000_000),
  unitPrice: z.number().min(0).max(1_000_000),
});
const input = z.object({
  clientId: z.string().uuid(),
  projectId: z.string().uuid().nullable().default(null),
  name: z.string().trim().min(1, "Intitulé obligatoire").max(200),
  lines: z.array(lineSchema).min(1, "Ajoutez au moins une ligne").max(30),
  notes: z.string().trim().max(1000).default(""),
});

const round2 = (n: number) => Math.round(n * 100) / 100;
export const linesTotal = (lines: Array<{ quantity: number; unitPrice: number }>) => round2(lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0));

type Row = { id: string; proposed_by: string; reviewer_user_id: string | null; first_by: string | null; first_by_name: string; first_at: string | null; first_note: string; proposed_by_name: string; client_id: string; project_id: string | null; name: string; lines: Array<{ name: string; unit: string; quantity: number; unitPrice: number }>; notes: string; total_ht: number; status: string; decision_note: string; created_at: string; source?: string; transcript?: string };
const view = (r: Row, clients: Map<string, string>) => ({ id: r.id, by: r.proposed_by_name, client: clients.get(r.client_id) ?? "Client", name: r.name, lines: r.lines, notes: r.notes, totalHt: Number(r.total_ht), status: r.status, firstBy: r.first_by_name, firstAt: r.first_at, firstNote: r.first_note, decisionNote: r.decision_note, createdAt: r.created_at, source: r.source ?? "manual", transcript: r.transcript ?? "" });
const clientNames = async (svc: SupabaseClient, companyId: string) => new Map(((await svc.from("clients").select("id,name,first_name").eq("company_id", companyId)).data as Array<{ id: string; name: string; first_name: string }> | null ?? []).map((c) => [c.id, [c.first_name, c.name].filter(Boolean).join(" ")]));

/** Listes minimales pour le formulaire du salarié : noms seulement, jamais de coordonnées ni de prix. */
export const getQuoteFormData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const m = await myMembership(context.userId, "quotes_propose");
    if (!m) return null;
    const [clients, projects] = await Promise.all([clientNames(m.svc, m.companyId), m.svc.from("projects").select("id,name").eq("company_id", m.companyId).order("name")]);
    return { clients: [...clients].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)), projects: (projects.data ?? []) as Array<{ id: string; name: string }> };
  });

export const proposeQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => input.parse(v))
  .handler(async ({ data, context }) => {
    const m = await myMembership(context.userId, "quotes_propose");
    if (!m) throw new Error("Droit de créer des devis non accordé.");
    const client = await m.svc.from("clients").select("id").eq("id", data.clientId).eq("company_id", m.companyId).maybeSingle();
    if (!client.data) throw new Error("Client introuvable.");
    if (data.projectId) {
      const p = await m.svc.from("projects").select("id").eq("id", data.projectId).eq("company_id", m.companyId).maybeSingle();
      if (!p.data) throw new Error("Chantier introuvable.");
    }
    const pending = await m.svc.from("quote_proposals").select("id", { count: "exact", head: true }).eq("company_id", m.companyId).eq("proposed_by", context.userId).in("status", ["pending_manager", "pending_final"]);
    if ((pending.count ?? 0) >= 20) throw new Error("Trop de devis en attente : attendez leur validation.");
    const route = await routeProposal(m.svc, m.companyId, m.employee?.id);
    const saved = await m.svc.from("quote_proposals").insert({ status: route.status, reviewer_user_id: route.reviewer_user_id, company_id: m.companyId, proposed_by: context.userId, proposed_by_name: m.employee?.name ?? "", client_id: data.clientId, project_id: data.projectId, name: data.name, lines: data.lines, notes: data.notes, total_ht: linesTotal(data.lines) });
    if (saved.error) throw new Error("Devis non enregistré.");
    return { ok: true };
  });

export const listMyQuoteProposals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const svc = await admin();
    const r = await svc.from("quote_proposals").select("*").eq("proposed_by", context.userId).order("created_at", { ascending: false }).limit(30);
    const rows = (r.data ?? []) as Row[];
    const names = rows.length ? await clientNames(svc, (r.data as Array<Row & { company_id: string }>)[0]!.company_id) : new Map<string, string>();
    // Un salarié voit l'état et le motif de refus, pas les montants des autres : ici ce sont les siens.
    return rows.map((x) => view(x, names));
  });

export const listPendingQuoteProposals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid().optional() }).parse(v ?? {}))
  .handler(async ({ data, context }) => {
    const a = await resolveActor(context.userId, data.companyId, context.supabase as unknown as SupabaseClient);
    const svc = await admin();
    const r = await svc.from("quote_proposals").select("*").eq("company_id", a.companyId).in("status", ["pending_manager", "pending_final"]).order("created_at");
    const names = await clientNames(svc, a.companyId);
    return ((r.data ?? []) as Row[]).filter((x) => canSee(a, x)).map((x) => view(x, names));
  });

/** Responsable : « transmettre » à la direction. Direction : valider (brouillon de devis créé, jamais envoyé) ou refuser. */
export const decideQuoteProposal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid().optional(), id: z.string().uuid(), approve: z.boolean(), note: z.string().trim().max(300).default("") }).parse(v))
  .handler(async ({ data, context }) => {
    const a = await resolveActor(context.userId, data.companyId, context.supabase as unknown as SupabaseClient);
    const svc = await admin();
    const found = await svc.from("quote_proposals").select("*").eq("id", data.id).eq("company_id", a.companyId).maybeSingle();
    const p = found.data as (Row & { company_id: string }) | null;
    if (!p) throw new Error("Devis introuvable.");
    const outcome = decide(a, p, data.approve, data.note);
    const now = new Date().toISOString();
    if (outcome === "forward") {
      const done = await svc.from("quote_proposals").update({ status: "pending_final", first_by: context.userId, first_by_name: a.name, first_at: now, first_note: data.note }).eq("id", data.id).eq("status", "pending_manager").select("id");
      if (done.error || !done.data?.length) throw new Error("Décision non enregistrée.");
      return { ok: true, outcome };
    }
    let quoteId: string | null = null;
    if (outcome === "approve") {
      const company = await svc.from("companies").select("tva_rate").eq("id", a.companyId).maybeSingle();
      const rate = Number((company.data as { tva_rate: number } | null)?.tva_rate ?? 0), vatRate = [0, 5.5, 10, 20].includes(rate) ? rate : 0;
      const lines = p.lines.map((l) => ({ name: l.name, unit: l.unit, quantity: l.quantity, unitPrice: l.unitPrice, vatRate, progress: 100, previousProgress: 0, previousBilledHT: 0 }));
      const { randomUUID } = await import("node:crypto");
      const created = await svc.from("quotes").insert({ company_id: a.companyId, name: p.name, client_id: p.client_id, project_id: p.project_id, lines, total_ht: linesTotal(p.lines), notes: [p.notes, `Devis simplifié créé par ${p.proposed_by_name || "un salarié"}, à compléter avant envoi.`].filter(Boolean).join("\n"), status: "Brouillon", kind: "Devis", version: 1, number: `BROUILLON-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}` }).select("id").single();
      if (created.error) throw new Error("Devis non créé.");
      quoteId = (created.data as { id: string }).id;
    }
    const done = await svc.from("quote_proposals").update({ status: outcome === "approve" ? "approved" : "rejected", decided_by: context.userId, decided_at: now, decision_note: data.note, quote_id: quoteId }).eq("id", data.id).eq("status", p.status).select("id");
    if (done.error || !done.data?.length) {
      if (quoteId) await svc.from("quotes").delete().eq("id", quoteId);
      throw new Error("Décision non enregistrée.");
    }
    return { ok: true, outcome };
  });

/** Nombre de devis simplifiés (dictés ou saisis) en attente de la décision finale du dirigeant (cloche en haut de page). */
export const countPendingQuotes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const a = await resolveActor(context.userId, data.companyId, context.supabase as unknown as SupabaseClient);
    const svc = await admin();
    const r = await svc.from("quote_proposals").select("id", { count: "exact", head: true }).eq("company_id", a.companyId).eq("status", "pending_final");
    return r.count ?? 0;
  });
