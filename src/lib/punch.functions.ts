import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin, myMembership, requireOwner, subjectOf } from "./team.server";
import { COLS, addDay, dayBounds, groupByDay, toPunch, type Row } from "./punch.server";
import { PUNCH_KINDS, allowedKinds, offlineTimeError, parisTime, dayAnomalies, dayState, parisDay, parisToUtc, punchError, sequenceError, workedMinutes, type Punch, type PunchKind } from "./punch";

/** Pointer : l'heure est fixée ici, par le serveur. Le salarié ne peut ni la choisir ni la modifier.
 *  Exception : un pointage fait hors réseau (`clientAt` + `clientId`) garde l'heure relevée sur le téléphone, bornée
 *  (jamais dans le futur, 36 h maximum de retard), marquée « hors ligne » pour le dirigeant, et dédoublonnée par `clientId`. */
export const punch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({
    kind: z.enum(PUNCH_KINDS), projectId: z.string().uuid().nullable().default(null),
    clientId: z.string().uuid().optional(), clientAt: z.string().datetime().optional(),
  }).parse(v))
  .handler(async ({ data, context }) => {
    const ctx = await myMembership(context.userId, "timesheets");
    if (!ctx) throw new Error("Accès au pointage non autorisé.");
    const subject = subjectOf(ctx);
    if (!subject) throw new Error("Votre fiche n'est pas liée : prévenez votre responsable.");
    const received = new Date();
    if (data.clientId) {
      const dup = await ctx.svc.from("time_punches").select("punched_at").eq("company_id", ctx.companyId).eq("client_id", data.clientId).maybeSingle();
      if (dup.data) return { at: (dup.data as { punched_at: string }).punched_at, duplicate: true as const, offline: true as const };
    }
    const offline = Boolean(data.clientId && data.clientAt);
    let at = received;
    if (offline) {
      at = new Date(data.clientAt!);
      const bad = offlineTimeError(at, received);
      if (bad) throw new Error(bad);
    }
    const { from, to } = dayBounds(parisDay(at));
    const today = await ctx.svc.from("time_punches").select(COLS).eq("company_id", ctx.companyId).eq(subject.col, subject.id).gte("punched_at", from).lt("punched_at", to).order("punched_at");
    if (today.error) throw new Error("Pointage indisponible.");
    const sameDay = (today.data as Row[]).map(toPunch);
    // Hors ligne : on vérifie l'enchaînement avec l'ensemble de la journée, heure du pointage comprise.
    const error = offline ? sequenceError([...sameDay, { kind: data.kind, at: at.toISOString() }]) : punchError(sameDay, data.kind);
    if (error) throw new Error(error);
    let projectId: string | null = null;
    if (data.kind === "arrivee") {
      if (!data.projectId) throw new Error("Choisissez le chantier avant de pointer votre arrivée.");
      if (ctx.worker && !ctx.worker.projectIds.includes(data.projectId)) throw new Error("Ce chantier ne fait pas partie de vos chantiers.");
      const project = await ctx.svc.from("projects").select("id").eq("id", data.projectId).eq("company_id", ctx.companyId).maybeSingle();
      if (!project.data) throw new Error("Chantier introuvable.");
      projectId = data.projectId;
    }
    const user = await ctx.svc.auth.admin.getUserById(context.userId);
    const row: Record<string, unknown> = { company_id: ctx.companyId, [subject.col]: subject.id, user_id: context.userId, project_id: projectId, kind: data.kind, last_sign_in_at: user.data.user?.last_sign_in_at ?? null };
    if (offline) Object.assign(row, { punched_at: at.toISOString(), client_id: data.clientId, source: "hors_ligne", note: `Pointé sans réseau, reçu à ${parisTime(received)} (heure du téléphone)` });
    const saved = await ctx.svc.from("time_punches").insert(row).select("punched_at").single();
    if (saved.error) {
      if (saved.error.code === "23505" && data.clientId) return { at: at.toISOString(), duplicate: true as const, offline: true as const };
      throw new Error("Pointage non enregistré, réessayez.");
    }
    return { at: (saved.data as { punched_at: string }).punched_at, duplicate: false as const, offline };
  });

/** Ma journée et mes derniers jours (lecture seule). */
export const getMyDay = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ctx = await myMembership(context.userId, "timesheets");
    const subject = ctx ? subjectOf(ctx) : null;
    if (!ctx || !subject) return null;
    const now = new Date(), today = parisDay(now), since = dayBounds(addDay(today, -14)).from;
    const [rows, controls] = await Promise.all([
      ctx.svc.from("time_punches").select(COLS).eq("company_id", ctx.companyId).eq(subject.col, subject.id).gte("punched_at", since).order("punched_at"),
      ctx.svc.from("work_day_controls").select("day").eq("company_id", ctx.companyId).eq(subject.col, subject.id).gte("day", addDay(today, -14)),
    ]);
    if (rows.error) throw new Error("Pointages indisponibles");
    const controlled = new Set((controls.data as Array<{ day: string }> | null ?? []).map((c) => c.day));
    const byDay = groupByDay(rows.data as Row[]);
    const todayRows = byDay.get(today) ?? [], todayPunches = todayRows.map(toPunch);
    const days = [...byDay.entries()].filter(([d]) => d !== today).sort((a, b) => b[0].localeCompare(a[0])).map(([day, list]) => {
      const w = workedMinutes(list.map(toPunch), now);
      return { day, minutes: w.minutes, complete: w.complete, controlled: controlled.has(day) };
    });
    return {
      today: { day: today, punches: todayRows.map((r) => ({ kind: r.kind, at: r.punched_at })), state: dayState(todayPunches), allowed: allowedKinds(todayPunches), minutes: workedMinutes(todayPunches, now).minutes },
      days,
    };
  });

/** Tableau de bord du dirigeant : qui est au travail maintenant, et les journées à contrôler. */
export const getLiveBoard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await requireOwner(context.supabase as unknown as SupabaseClient, context.userId, data.companyId);
    const svc = await admin(), now = new Date(), today = parisDay(now);
    const [employees, rows, controls, projects] = await Promise.all([
      svc.from("employees").select("id,name,user_id,employment_status").eq("company_id", data.companyId).order("name"),
      svc.from("time_punches").select(COLS).eq("company_id", data.companyId).gte("punched_at", dayBounds(addDay(today, -31)).from).order("punched_at"),
      svc.from("work_day_controls").select("employee_id,day").eq("company_id", data.companyId).gte("day", addDay(today, -31)),
      svc.from("projects").select("id,name").eq("company_id", data.companyId),
    ]);
    if (employees.error || rows.error) throw new Error("Pointages indisponibles");
    const emps = (employees.data as Array<{ id: string; name: string; user_id: string | null; employment_status: string | null }>).filter((e) => e.employment_status !== "parti");
    const projectName = (id: string | null | undefined) => (projects.data as Array<{ id: string; name: string }> | null)?.find((p) => p.id === id)?.name ?? "";
    const controlled = new Set((controls.data as Array<{ employee_id: string | null; day: string }> | null ?? []).map((c) => `${c.employee_id}|${c.day}`));
    const all = (rows.data as Row[]).filter((r) => r.employee_id);
    const live = await Promise.all(emps.map(async (e) => {
      const mine = all.filter((r) => r.employee_id === e.id), todayRows = mine.filter((r) => parisDay(r.punched_at) === today), list = todayRows.map(toPunch);
      const arrival = todayRows.find((r) => r.kind === "arrivee");
      const lastSignIn = e.user_id ? (await svc.auth.admin.getUserById(e.user_id)).data.user?.last_sign_in_at ?? null : null;
      return { employeeId: e.id, name: e.name, hasAccount: Boolean(e.user_id), state: dayState(list), arrivalAt: arrival?.punched_at ?? null, project: projectName(arrival?.project_id), minutes: workedMinutes(list, now).minutes, punches: todayRows.map((r) => ({ kind: r.kind, at: r.punched_at, source: r.source, note: r.note, signIn: r.last_sign_in_at })), lastSignInAt: lastSignIn };
    }));
    const toControl: Array<{ employeeId: string; name: string; day: string; minutes: number; complete: boolean; anomalies: string[]; project: string; punches: Array<{ kind: PunchKind; at: string; source: string; note: string }> }> = [];
    for (const e of emps) {
      const byDay = groupByDay(all.filter((r) => r.employee_id === e.id));
      for (const [day, list] of byDay) {
        if (controlled.has(`${e.id}|${day}`)) continue;
        const punches = list.map(toPunch), w = workedMinutes(punches, now);
        if (day === today && !w.complete) continue;
        toControl.push({ employeeId: e.id, name: e.name, day, minutes: w.minutes, complete: w.complete, anomalies: dayAnomalies(punches), project: projectName(list.find((r) => r.kind === "arrivee")?.project_id), punches: list.map((r) => ({ kind: r.kind, at: r.punched_at, source: r.source, note: r.note })) });
      }
    }
    toControl.sort((a, b) => b.day.localeCompare(a.day) || a.name.localeCompare(b.name));
    return { now: now.toISOString(), live, toControl };
  });

/** Le dirigeant contrôle une journée complète : elle devient une ligne de pointage pour la paie. */
export const validateDay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), employeeId: z.string().uuid(), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(v))
  .handler(async ({ data, context }) => {
    await requireOwner(context.supabase as unknown as SupabaseClient, context.userId, data.companyId);
    const svc = await admin(), { from, to } = dayBounds(data.day);
    const rows = await svc.from("time_punches").select(COLS).eq("company_id", data.companyId).eq("employee_id", data.employeeId).gte("punched_at", from).lt("punched_at", to).order("punched_at");
    if (rows.error) throw new Error("Pointages indisponibles");
    const list = rows.data as Row[], punches = list.map(toPunch), w = workedMinutes(punches, new Date());
    if (!w.complete) throw new Error("Journée incomplète : ajoutez le pointage manquant (avec un motif) avant de valider.");
    const projectId = list.find((r) => r.kind === "arrivee")?.project_id ?? null;
    if (!projectId) throw new Error("Chantier manquant : ajoutez l'arrivée avec le chantier concerné.");
    const control = await svc.from("work_day_controls").insert({ company_id: data.companyId, employee_id: data.employeeId, day: data.day, net_minutes: w.minutes, project_id: projectId, validated_by: context.userId }).select("id").single();
    if (control.error) throw new Error(control.error.code === "23505" ? "Cette journée est déjà validée." : "Validation impossible.");
    const emp = await svc.from("employees").select("user_id").eq("id", data.employeeId).maybeSingle();
    const sheet = await svc.from("timesheets").insert({ company_id: data.companyId, employee_id: data.employeeId, project_id: projectId, entry_date: data.day, hours: Math.round((w.minutes / 60) * 100) / 100, days: 0, notes: `Pointage horodaté contrôlé (pause déduite : ${w.pauseMinutes} min)`, payment_status: "pending", name: `Pointage ${data.day}`, entered_by: (emp.data as { user_id: string | null } | null)?.user_id ?? null }).select("id").single();
    if (sheet.error) {
      await svc.from("work_day_controls").delete().eq("id", (control.data as { id: string }).id);
      throw new Error("Validation impossible : ligne de paie non créée.");
    }
    await svc.from("work_day_controls").update({ timesheet_id: (sheet.data as { id: string }).id }).eq("id", (control.data as { id: string }).id);
    return { ok: true, minutes: w.minutes };
  });

/** Pointage oublié : le dirigeant l'ajoute avec un motif. L'original n'est jamais modifié, la correction est tracée. */
export const addMissingPunch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), employeeId: z.string().uuid(), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), kind: z.enum(PUNCH_KINDS), projectId: z.string().uuid().nullable().default(null), note: z.string().trim().min(3, "Motif obligatoire").max(300) }).parse(v))
  .handler(async ({ data, context }) => {
    await requireOwner(context.supabase as unknown as SupabaseClient, context.userId, data.companyId);
    const svc = await admin(), at = parisToUtc(data.day, data.time);
    if (at.getTime() > Date.now()) throw new Error("Impossible d'ajouter un pointage dans le futur.");
    const done = await svc.from("work_day_controls").select("id").eq("company_id", data.companyId).eq("employee_id", data.employeeId).eq("day", data.day).maybeSingle();
    if (done.data) throw new Error("Cette journée est déjà validée.");
    const { from, to } = dayBounds(data.day);
    const rows = await svc.from("time_punches").select(COLS).eq("company_id", data.companyId).eq("employee_id", data.employeeId).gte("punched_at", from).lt("punched_at", to);
    const error = sequenceError([...(rows.data as Row[] ?? []).map(toPunch), { kind: data.kind, at: at.toISOString() }]);
    if (error) throw new Error(error);
    if (data.kind === "arrivee") {
      if (!data.projectId) throw new Error("Indiquez le chantier de l'arrivée.");
      const project = await svc.from("projects").select("id").eq("id", data.projectId).eq("company_id", data.companyId).maybeSingle();
      if (!project.data) throw new Error("Chantier introuvable.");
    }
    const saved = await svc.from("time_punches").insert({ company_id: data.companyId, employee_id: data.employeeId, user_id: context.userId, project_id: data.kind === "arrivee" ? data.projectId : null, kind: data.kind, punched_at: at.toISOString(), source: "dirigeant", note: data.note });
    if (saved.error) throw new Error("Pointage non ajouté.");
    return { ok: true };
  });

export const listCompanyProjects = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await requireOwner(context.supabase as unknown as SupabaseClient, context.userId, data.companyId);
    const svc = await admin();
    const r = await svc.from("projects").select("id,name").eq("company_id", data.companyId).order("name");
    return (r.data ?? []) as Array<{ id: string; name: string }>;
  });
