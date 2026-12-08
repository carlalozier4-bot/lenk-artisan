import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin, resolveActor, routeProposal } from "./team.server";
import { refund, takeCredit, voiceActor } from "./voice.server";
import { AUDIO_MIMES, MAX_AUDIO_BYTES } from "./voice";
import { parisDay } from "./punch";
import { REPORT_MAX, assertCanDecide, canSeeReport, cleanReportText, reportDateError, reportDateSchema, type ReportAuthorKind, type ReportStatus, type ReportView } from "./reports";

type Row = { id: string; company_id: string; project_id: string; report_date: string; author_user_id: string; author_name: string; author_kind: ReportAuthorKind; text: string; original_text: string; status: ReportStatus; reviewer_user_id: string | null; edited: boolean; decided_by_name: string; decision_note: string; created_at: string };
const COLS = "id,company_id,project_id,report_date,author_user_id,author_name,author_kind,text,original_text,status,reviewer_user_id,edited,decided_by_name,decision_note,created_at";
const asClient = (c: { supabase: unknown }) => c.supabase as SupabaseClient;

async function view(svc: SupabaseClient, rows: Row[]): Promise<ReportView[]> {
  const ids = [...new Set(rows.map((r) => r.project_id))];
  const names = new Map<string, string>();
  if (ids.length) for (const p of ((await svc.from("projects").select("id,name").in("id", ids)).data ?? []) as Array<{ id: string; name: string }>) names.set(p.id, p.name);
  return rows.map((r) => ({ id: r.id, projectId: r.project_id, projectName: names.get(r.project_id) ?? "Chantier", date: r.report_date, text: r.text, original: r.edited ? r.original_text : "", edited: r.edited, authorName: r.author_name || "—", authorKind: r.author_kind, status: r.status, createdAt: r.created_at, decidedByName: r.decided_by_name, decisionNote: r.decision_note }));
}

/** Dictée du compte rendu : transcription seule (le texte reste une note à relire, sans mise en forme IA). L'audio n'est jamais conservé. */
export const dictateReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid().optional(), audio: z.string().min(100).max(Math.ceil((MAX_AUDIO_BYTES * 4) / 3) + 8), mime: z.enum(AUDIO_MIMES) }).parse(v))
  .handler(async ({ data, context }) => {
    const a = await voiceActor(context.userId, data.companyId, asClient(context), "report");
    const bytes = Uint8Array.from(atob(data.audio), (c) => c.charCodeAt(0));
    if (bytes.byteLength > MAX_AUDIO_BYTES) throw new Error("Enregistrement trop long : recommencez en plus court.");
    const taken = await takeCredit(a.svc, a.companyId, "report", context.userId);
    try {
      const { transcribeFrench } = await import("@/lib/ai.server");
      const transcript = cleanReportText(await transcribeFrench(a.svc, a.companyId, new Blob([bytes], { type: data.mime })));
      await a.svc.from("ai_usage").insert({ company_id: a.companyId, kind: "voice_report", input_tokens: 0, output_tokens: 0 });
      return { transcript };
    } catch (err) { await refund(a.svc, a.companyId, "report", taken, context.userId); throw err; }
  });

/** Envoi du compte rendu relu. Dirigeant : peut le publier tout de suite (sa relecture vaut validation). Équipe : validation par le responsable désigné, sinon par la direction. */
export const submitReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    companyId: z.string().uuid().optional(), projectId: z.string().uuid(), reportDate: reportDateSchema,
    text: z.string().max(REPORT_MAX).transform(cleanReportText).refine((t) => t.length >= 10, "Le compte rendu est trop court."),
    original: z.string().max(REPORT_MAX).default(""), source: z.enum(["voice", "manual"]).default("voice"),
    reviewed: z.literal(true, { message: "Confirmez que vous avez relu le texte." }), publishNow: z.boolean().default(false),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const a = await voiceActor(context.userId, data.companyId, asClient(context), "report");
    const err = reportDateError(data.reportDate, parisDay(new Date()));
    if (err) throw new Error(err);
    const project = await a.svc.from("projects").select("id").eq("id", data.projectId).eq("company_id", a.companyId).maybeSingle();
    if (!project.data) throw new Error("Chantier introuvable.");
    if (a.worker && !a.worker.projectIds.includes(data.projectId)) throw new Error("Ce chantier ne fait pas partie de vos chantiers.");
    const pending = await a.svc.from("daily_reports").select("id", { count: "exact", head: true }).eq("company_id", a.companyId).eq("author_user_id", context.userId).eq("status", "pending");
    if ((pending.count ?? 0) >= 20) throw new Error("Trop de comptes rendus en attente : attendez leur validation.");
    const kind: ReportAuthorKind = a.owner ? "dirigeant" : a.worker ? "externe" : "salarie";
    const route = a.owner ? { status: "pending_final" as const, reviewer_user_id: null as string | null } : await routeProposal(a.svc, a.companyId, a.employeeId);
    const publish = a.owner && data.publishNow;
    const now = new Date().toISOString();
    const saved = await a.svc.from("daily_reports").insert({
      company_id: a.companyId, project_id: data.projectId, report_date: data.reportDate, author_user_id: context.userId, author_name: a.name, author_kind: kind,
      text: data.text, original_text: data.original ? cleanReportText(data.original) : data.text, edited: Boolean(data.original) && cleanReportText(data.original) !== data.text, source: data.source,
      reviewer_user_id: route.status === "pending_manager" ? route.reviewer_user_id : null,
      ...(publish ? { status: "approved", decided_by: context.userId, decided_by_name: a.name || "Dirigeant", decided_at: now } : {}),
    });
    if (saved.error) throw new Error("Compte rendu non enregistré.");
    return { ok: true, published: publish, awaiting: route.status === "pending_manager" ? "responsable" : "direction" } as const;
  });

/** Mes comptes rendus et leur état. */
export const listMyReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid().optional() }).parse(v ?? {}))
  .handler(async ({ data, context }) => {
    const a = await voiceActor(context.userId, data.companyId, asClient(context), "report");
    const r = await a.svc.from("daily_reports").select(COLS).eq("company_id", a.companyId).eq("author_user_id", context.userId).order("created_at", { ascending: false }).limit(30);
    return view(a.svc, (r.data ?? []) as Row[]);
  });

/** Comptes rendus à valider (et historique récent) pour le dirigeant, la direction / RH et les responsables d'équipe. */
export const listReportsToReview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid().optional() }).parse(v ?? {}))
  .handler(async ({ data, context }) => {
    const a = await resolveActor(context.userId, data.companyId, asClient(context));
    const svc = await admin();
    const r = await svc.from("daily_reports").select(COLS).eq("company_id", a.companyId).order("created_at", { ascending: false }).limit(150);
    const rows = ((r.data ?? []) as Row[]).filter((x) => canSeeReport(a, x));
    return { pending: await view(svc, rows.filter((x) => x.status === "pending")), history: await view(svc, rows.filter((x) => x.status !== "pending").slice(0, 40)) };
  });

/** Publier (éventuellement après correction du texte) ou refuser. Seul le texte validé est visible par le client VIP. */
export const decideReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid().optional(), id: z.string().uuid(), approve: z.boolean(), text: z.string().max(REPORT_MAX).optional(), note: z.string().trim().max(300).default("") }).parse(v))
  .handler(async ({ data, context }) => {
    const a = await resolveActor(context.userId, data.companyId, asClient(context));
    const svc = await admin();
    const found = await svc.from("daily_reports").select(COLS).eq("id", data.id).eq("company_id", a.companyId).maybeSingle();
    const r = found.data as Row | null;
    if (!r) throw new Error("Compte rendu introuvable.");
    assertCanDecide(a, r, data.approve, data.note);
    const text = data.text !== undefined ? cleanReportText(data.text) : r.text;
    if (data.approve && text.length < 10) throw new Error("Le compte rendu est trop court.");
    const upd = await svc.from("daily_reports").update({
      status: data.approve ? "approved" : "rejected", decided_by: context.userId, decided_by_name: a.name || (a.isOwner ? "Dirigeant" : ""), decided_at: new Date().toISOString(), decision_note: data.note,
      ...(data.approve && text !== r.text ? { text, edited: true } : {}),
    }).eq("id", data.id).eq("status", "pending").select("id");
    if (upd.error || !upd.data?.length) throw new Error("Décision non enregistrée.");
    return { ok: true };
  });

/** Nombre de comptes rendus à valider par le dirigeant (cloche en haut de page). */
export const countPendingReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const a = await resolveActor(context.userId, data.companyId, asClient(context));
    const svc = await admin();
    const r = await svc.from("daily_reports").select("id", { count: "exact", head: true }).eq("company_id", a.companyId).eq("status", "pending");
    return r.count ?? 0;
  });
