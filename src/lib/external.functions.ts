import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin, hashToken, requireOwner, siteOrigin } from "./team.server";
import { normalizeWorker } from "./external";
import { PUNCH_KINDS, dayAnomalies, dayState, parisDay, parisToUtc, sequenceError, workedMinutes, type PunchKind } from "./punch";
import { COLS, addDay, dayBounds, groupByDay, toPunch, type Row } from "./punch.server";

const kindSchema = z.enum(["sous_traitant", "extra"]);
const owner = async (context: { supabase: unknown; userId: string }, companyId: string) => {
  await requireOwner(context.supabase as SupabaseClient, context.userId, companyId);
  return admin();
};

type Worker = Record<string, unknown> & { id: string; kind: string; status: string; user_id: string | null; project_ids: string[] };

/** Fiches du dirigeant, avec l'état de l'accès (aucun, lien envoyé, actif). */
export const listWorkers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId);
    const [workers, invites, projects] = await Promise.all([
      svc.from("external_workers").select("*").eq("company_id", data.companyId).order("display_name"),
      svc.from("company_invitations").select("worker_id,expires_at").eq("company_id", data.companyId).not("worker_id", "is", null).is("used_at", null).gt("expires_at", new Date().toISOString()),
      svc.from("projects").select("id,name").eq("company_id", data.companyId).order("name"),
    ]);
    if (workers.error) throw new Error("Fiches indisponibles");
    const pending = new Set(((invites.data ?? []) as Array<{ worker_id: string }>).map((i) => i.worker_id));
    return {
      projects: (projects.data ?? []) as Array<{ id: string; name: string }>,
      workers: (workers.data as Worker[]).map((w) => ({ ...w, access: w.user_id ? "actif" : pending.has(w.id) ? "invite" : "aucun" as "actif" | "invite" | "aucun" })),
    };
  });

export const saveWorker = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), id: z.string().uuid().optional(), kind: kindSchema, fields: z.record(z.string(), z.unknown()), projectIds: z.array(z.string().uuid()).max(100).default([]) }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId);
    const row = normalizeWorker(data.kind, data.fields);
    if (data.projectIds.length) {
      const ok = await svc.from("projects").select("id").eq("company_id", data.companyId).in("id", data.projectIds);
      if ((ok.data?.length ?? 0) !== new Set(data.projectIds).size) throw new Error("Chantier introuvable.");
    }
    const values = { ...row, project_ids: data.projectIds };
    if (data.id) {
      const done = await svc.from("external_workers").update(values).eq("id", data.id).eq("company_id", data.companyId).eq("kind", data.kind).select("id");
      if (done.error || !done.data?.length) throw new Error("Fiche non enregistrée.");
      return { id: data.id };
    }
    const created = await svc.from("external_workers").insert({ ...values, company_id: data.companyId, kind: data.kind }).select("id").single();
    if (created.error) throw new Error("Fiche non créée.");
    return { id: (created.data as { id: string }).id };
  });

/** Archiver coupe aussi l'accès : l'intervenant ne peut plus pointer. */
export const setWorkerStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), workerId: z.string().uuid(), status: z.enum(["actif", "archive"]) }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId);
    const done = await svc.from("external_workers").update({ status: data.status }).eq("id", data.workerId).eq("company_id", data.companyId).select("id");
    if (done.error || !done.data?.length) throw new Error("Statut non modifié.");
    return { ok: true };
  });

export const createWorkerInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), workerId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId);
    const w = await svc.from("external_workers").select("id,user_id,status,project_ids").eq("id", data.workerId).eq("company_id", data.companyId).maybeSingle();
    const row = w.data as { id: string; user_id: string | null; status: string; project_ids: string[] } | null;
    if (!row) throw new Error("Fiche introuvable.");
    if (row.status !== "actif") throw new Error("Cette fiche est archivée.");
    if (row.user_id) throw new Error("Cette personne a déjà un accès.");
    if (row.project_ids.length === 0) throw new Error("Choisissez d'abord au moins un chantier concerné dans la fiche.");
    const { randomBytes } = await import("node:crypto");
    const token = randomBytes(32).toString("base64url");
    await svc.from("company_invitations").delete().eq("company_id", data.companyId).eq("worker_id", data.workerId).is("used_at", null);
    const saved = await svc.from("company_invitations").insert({ company_id: data.companyId, worker_id: data.workerId, token_hash: await hashToken(token), permissions: ["timesheets", "site_logs"], created_by: context.userId });
    if (saved.error) throw new Error("Invitation non créée");
    return { link: `${siteOrigin()}/rejoindre?token=${token}` };
  });

export const revokeWorkerAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), workerId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId);
    const w = await svc.from("external_workers").select("user_id").eq("id", data.workerId).eq("company_id", data.companyId).maybeSingle();
    const userId = (w.data as { user_id: string | null } | null)?.user_id;
    await svc.from("company_invitations").delete().eq("company_id", data.companyId).eq("worker_id", data.workerId).is("used_at", null);
    if (userId) {
      await svc.from("company_members").delete().eq("company_id", data.companyId).eq("user_id", userId).eq("role", "external");
      await svc.from("external_workers").update({ user_id: null }).eq("id", data.workerId).eq("company_id", data.companyId);
    }
    return { ok: true };
  });

const dayKey = (day: string) => day;

/** Pointages en direct des sous-traitants et extras, et journées à contrôler. */
export const getWorkersBoard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId), now = new Date(), today = parisDay(now);
    const [workers, rows, controls, projects] = await Promise.all([
      svc.from("external_workers").select("id,display_name,kind,user_id,status").eq("company_id", data.companyId).eq("status", "actif").order("display_name"),
      svc.from("time_punches").select(COLS).eq("company_id", data.companyId).not("worker_id", "is", null).gte("punched_at", dayBounds(addDay(today, -31)).from).order("punched_at"),
      svc.from("work_day_controls").select("worker_id,day").eq("company_id", data.companyId).not("worker_id", "is", null).gte("day", addDay(today, -31)),
      svc.from("projects").select("id,name").eq("company_id", data.companyId),
    ]);
    if (workers.error || rows.error) throw new Error("Pointages indisponibles");
    const list = workers.data as Array<{ id: string; display_name: string; kind: string; user_id: string | null }>;
    const pname = (id: string | null | undefined) => (projects.data as Array<{ id: string; name: string }> | null)?.find((p) => p.id === id)?.name ?? "";
    const done = new Set((controls.data as Array<{ worker_id: string; day: string }> | null ?? []).map((c) => `${c.worker_id}|${dayKey(c.day)}`));
    const all = rows.data as Row[];
    const live = await Promise.all(list.map(async (w) => {
      const mine = all.filter((r) => r.worker_id === w.id), todayRows = mine.filter((r) => parisDay(r.punched_at) === today), punches = todayRows.map(toPunch);
      const arrival = todayRows.find((r) => r.kind === "arrivee");
      const lastSignInAt = w.user_id ? (await svc.auth.admin.getUserById(w.user_id)).data.user?.last_sign_in_at ?? null : null;
      return { workerId: w.id, name: w.display_name, kind: w.kind, hasAccount: Boolean(w.user_id), state: dayState(punches), arrivalAt: arrival?.punched_at ?? null, project: pname(arrival?.project_id), minutes: workedMinutes(punches, now).minutes, punches: todayRows.map((r) => ({ kind: r.kind, at: r.punched_at, source: r.source })), lastSignInAt };
    }));
    const toControl: Array<{ workerId: string; name: string; day: string; minutes: number; complete: boolean; anomalies: string[]; project: string; punches: Array<{ kind: PunchKind; at: string; source: string }> }> = [];
    for (const w of list) {
      for (const [day, dayRows] of groupByDay(all.filter((r) => r.worker_id === w.id))) {
        if (done.has(`${w.id}|${day}`)) continue;
        const punches = dayRows.map(toPunch), wk = workedMinutes(punches, now);
        if (day === today && !wk.complete) continue;
        toControl.push({ workerId: w.id, name: w.display_name, day, minutes: wk.minutes, complete: wk.complete, anomalies: dayAnomalies(punches), project: pname(dayRows.find((r) => r.kind === "arrivee")?.project_id), punches: dayRows.map((r) => ({ kind: r.kind, at: r.punched_at, source: r.source })) });
      }
    }
    toControl.sort((a, b) => b.day.localeCompare(a.day) || a.name.localeCompare(b.name));
    return { live, toControl };
  });

/** Contrôle d'une journée d'un intervenant externe : enregistre les heures nettes (pas de ligne de paie : il se facture). */
export const validateWorkerDay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), workerId: z.string().uuid(), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId), { from, to } = dayBounds(data.day);
    const rows = await svc.from("time_punches").select(COLS).eq("company_id", data.companyId).eq("worker_id", data.workerId).gte("punched_at", from).lt("punched_at", to).order("punched_at");
    if (rows.error) throw new Error("Pointages indisponibles");
    const list = rows.data as Row[], w = workedMinutes(list.map(toPunch), new Date());
    if (!w.complete) throw new Error("Journée incomplète : ajoutez le pointage manquant (avec un motif) avant de valider.");
    const projectId = list.find((r) => r.kind === "arrivee")?.project_id ?? null;
    const ins = await svc.from("work_day_controls").insert({ company_id: data.companyId, worker_id: data.workerId, day: data.day, net_minutes: w.minutes, project_id: projectId, validated_by: context.userId });
    if (ins.error) throw new Error(ins.error.code === "23505" ? "Cette journée est déjà validée." : "Validation impossible.");
    return { ok: true, minutes: w.minutes };
  });

export const addWorkerMissingPunch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), workerId: z.string().uuid(), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), kind: z.enum(PUNCH_KINDS), projectId: z.string().uuid().nullable().default(null), note: z.string().trim().min(3, "Motif obligatoire").max(300) }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId), at = parisToUtc(data.day, data.time);
    if (at.getTime() > Date.now()) throw new Error("Impossible d'ajouter un pointage dans le futur.");
    const done = await svc.from("work_day_controls").select("id").eq("company_id", data.companyId).eq("worker_id", data.workerId).eq("day", data.day).maybeSingle();
    if (done.data) throw new Error("Cette journée est déjà validée.");
    const { from, to } = dayBounds(data.day);
    const rows = await svc.from("time_punches").select(COLS).eq("company_id", data.companyId).eq("worker_id", data.workerId).gte("punched_at", from).lt("punched_at", to);
    const error = sequenceError([...(rows.data as Row[] ?? []).map(toPunch), { kind: data.kind, at: at.toISOString() }]);
    if (error) throw new Error(error);
    if (data.kind === "arrivee") {
      if (!data.projectId) throw new Error("Indiquez le chantier de l'arrivée.");
      const p = await svc.from("projects").select("id").eq("id", data.projectId).eq("company_id", data.companyId).maybeSingle();
      if (!p.data) throw new Error("Chantier introuvable.");
    }
    const saved = await svc.from("time_punches").insert({ company_id: data.companyId, worker_id: data.workerId, user_id: context.userId, project_id: data.kind === "arrivee" ? data.projectId : null, kind: data.kind, punched_at: at.toISOString(), source: "dirigeant", note: data.note });
    if (saved.error) throw new Error("Pointage non ajouté.");
    return { ok: true };
  });

/** Décomptes du mois des sous-traitants et extras : journées contrôlées, tarif de la fiche, journées pointées restant à contrôler. */
export const getWorkerStatements = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId), [y, m] = data.period.split("-").map(Number) as [number, number];
    const first = `${data.period}-01`, last = `${data.period}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
    const [co, workers, controls, punches, projects] = await Promise.all([
      svc.from("companies").select("name").eq("id", data.companyId).maybeSingle(),
      svc.from("external_workers").select("id,display_name,kind,siret,pay_mode,rate_ht,status").eq("company_id", data.companyId).order("display_name"),
      svc.from("work_day_controls").select("worker_id,day,net_minutes,project_id").eq("company_id", data.companyId).not("worker_id", "is", null).gte("day", first).lte("day", last).order("day"),
      svc.from("time_punches").select(COLS).eq("company_id", data.companyId).not("worker_id", "is", null).gte("punched_at", dayBounds(first).from).lt("punched_at", dayBounds(addDay(last, 1)).from),
      svc.from("projects").select("id,name").eq("company_id", data.companyId),
    ]);
    if (workers.error || controls.error || punches.error) throw new Error("Décomptes indisponibles");
    const pname = (id: string | null) => (projects.data as Array<{ id: string; name: string }> | null)?.find((p) => p.id === id)?.name ?? "";
    const ctl = controls.data as Array<{ worker_id: string; day: string; net_minutes: number; project_id: string | null }>;
    const rows = punches.data as Row[];
    return {
      company: String((co.data as { name?: string } | null)?.name ?? ""),
      workers: (workers.data as Array<{ id: string; display_name: string; kind: "sous_traitant" | "extra"; siret: string | null; pay_mode: string | null; rate_ht: number | null; status: string }>)
        .map((w) => {
          const days = ctl.filter((c) => c.worker_id === w.id).map((c) => ({ day: String(c.day).slice(0, 10), minutes: Number(c.net_minutes), project: pname(c.project_id) }));
          const done = new Set(days.map((d) => d.day));
          const toControl = [...groupByDay(rows.filter((r) => r.worker_id === w.id)).keys()].filter((d) => !done.has(d)).length;
          return { id: w.id, name: w.display_name, kind: w.kind, siret: w.siret ?? "", payMode: (["hourly", "daily", "fixed"].includes(String(w.pay_mode)) ? w.pay_mode : "hourly") as "hourly" | "daily" | "fixed", rateHt: w.rate_ht == null ? null : Number(w.rate_ht), status: w.status, days, daysToControl: toControl };
        }).filter((w) => w.status === "actif" || w.days.length > 0),
    };
  });
