import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { INVITATION_ERRORS, isEmployeePermission } from "./team";
import { admin, hashToken, requireOwner, siteOrigin } from "./team.server";

const permissionsSchema = z.array(z.string().refine(isEmployeePermission)).min(1).max(7);

export const listTeam = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await admin();
    await requireOwner(context.supabase as unknown as SupabaseClient, context.userId, data.companyId);
    const [members, employees, invitations, teams] = await Promise.all([
      svc.from("company_members").select("id,user_id,role,permissions").eq("company_id", data.companyId).neq("role", "external"),
      svc.from("employees").select("id,name,user_id,team_id").eq("company_id", data.companyId).order("name"),
      svc.from("company_invitations").select("id,employee_id,permissions,expires_at").eq("company_id", data.companyId).not("employee_id", "is", null).is("used_at", null).gt("expires_at", new Date().toISOString()),
      svc.from("teams").select("id,name,leader_employee_id").eq("company_id", data.companyId).order("name"),
    ]);
    if (members.error || employees.error || invitations.error) throw new Error("Équipe indisponible");
    const emp = employees.data as Array<{ id: string; name: string; user_id: string | null; team_id: string | null }>;
    const rows = await Promise.all((members.data as Array<{ id: string; user_id: string; permissions: string[] }>).map(async (m) => {
      const user = await svc.auth.admin.getUserById(m.user_id);
      return { id: m.id, userId: m.user_id, email: user.data.user?.email ?? "", permissions: m.permissions, employeeName: emp.find((e) => e.user_id === m.user_id)?.name ?? "" };
    }));
    return {
      members: rows,
      pending: (invitations.data as Array<{ id: string; employee_id: string; permissions: string[]; expires_at: string }>).map((i) => ({ id: i.id, employeeId: i.employee_id, employeeName: emp.find((e) => e.id === i.employee_id)?.name ?? "", permissions: i.permissions, expiresAt: i.expires_at })),
      employees: emp.map((e) => ({ id: e.id, name: e.name, hasAccount: Boolean(e.user_id), teamId: e.team_id ?? "" })),
      teams: ((teams.data ?? []) as Array<{ id: string; name: string; leader_employee_id: string | null }>).map((t) => ({ id: t.id, name: t.name, leaderId: t.leader_employee_id ?? "" })),
      invitable: emp.filter((e) => !e.user_id).map((e) => ({ id: e.id, name: e.name })),
    };
  });

export const createInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), employeeId: z.string().uuid(), permissions: permissionsSchema }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await admin();
    await requireOwner(context.supabase as unknown as SupabaseClient, context.userId, data.companyId);
    const emp = await svc.from("employees").select("id,user_id").eq("id", data.employeeId).eq("company_id", data.companyId).maybeSingle();
    if (!emp.data) throw new Error("Fiche salarié introuvable.");
    if ((emp.data as { user_id: string | null }).user_id) throw new Error("Ce salarié a déjà un compte.");
    const { randomBytes } = await import("node:crypto");
    const token = randomBytes(32).toString("base64url");
    await svc.from("company_invitations").delete().eq("company_id", data.companyId).eq("employee_id", data.employeeId).is("used_at", null);
    const saved = await svc.from("company_invitations").insert({ company_id: data.companyId, employee_id: data.employeeId, token_hash: await hashToken(token), permissions: data.permissions, created_by: context.userId });
    if (saved.error) throw new Error("Invitation non créée");
    return { link: `${siteOrigin()}/rejoindre?token=${token}` };
  });

export const revokeInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), invitationId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await admin();
    await requireOwner(context.supabase as unknown as SupabaseClient, context.userId, data.companyId);
    await svc.from("company_invitations").delete().eq("id", data.invitationId).eq("company_id", data.companyId).is("used_at", null);
    return { ok: true };
  });

export const updateMemberPermissions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), memberId: z.string().uuid(), permissions: permissionsSchema }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await admin();
    await requireOwner(context.supabase as unknown as SupabaseClient, context.userId, data.companyId);
    const done = await svc.from("company_members").update({ permissions: data.permissions }).eq("id", data.memberId).eq("company_id", data.companyId).select("id");
    if (done.error || !done.data?.length) throw new Error("Droits non modifiés");
    return { ok: true };
  });

const ownerOf = async (context: { supabase: unknown; userId: string }, companyId: string) => {
  await requireOwner(context.supabase as SupabaseClient, context.userId, companyId);
  return admin();
};

export const createTeam = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), name: z.string().trim().min(1, "Nom obligatoire").max(80), leaderId: z.string().uuid().nullable() }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await ownerOf(context, data.companyId);
    if (data.leaderId) {
      const boss = await svc.from("employees").select("id").eq("id", data.leaderId).eq("company_id", data.companyId).maybeSingle();
      if (!boss.data) throw new Error("Responsable introuvable.");
    }
    const saved = await svc.from("teams").insert({ company_id: data.companyId, name: data.name, leader_employee_id: data.leaderId });
    if (saved.error) throw new Error(saved.error.code === "23505" ? "Ce nom d'équipe existe déjà." : "Équipe non créée.");
    return { ok: true };
  });

export const updateTeam = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), teamId: z.string().uuid(), leaderId: z.string().uuid().nullable() }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await ownerOf(context, data.companyId);
    if (data.leaderId) {
      const boss = await svc.from("employees").select("id").eq("id", data.leaderId).eq("company_id", data.companyId).maybeSingle();
      if (!boss.data) throw new Error("Responsable introuvable.");
    }
    const done = await svc.from("teams").update({ leader_employee_id: data.leaderId }).eq("id", data.teamId).eq("company_id", data.companyId).select("id");
    if (done.error || !done.data?.length) throw new Error("Équipe non modifiée.");
    return { ok: true };
  });

export const deleteTeam = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), teamId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await ownerOf(context, data.companyId);
    await svc.from("teams").delete().eq("id", data.teamId).eq("company_id", data.companyId);
    return { ok: true };
  });

/** Place un salarié dans une équipe (ou dans aucune). */
export const setEmployeeTeam = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), employeeId: z.string().uuid(), teamId: z.string().uuid().nullable() }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await ownerOf(context, data.companyId);
    if (data.teamId) {
      const team = await svc.from("teams").select("id").eq("id", data.teamId).eq("company_id", data.companyId).maybeSingle();
      if (!team.data) throw new Error("Équipe introuvable.");
    }
    const done = await svc.from("employees").update({ team_id: data.teamId }).eq("id", data.employeeId).eq("company_id", data.companyId).select("id");
    if (done.error || !done.data?.length) throw new Error("Salarié non déplacé.");
    return { ok: true };
  });

export const removeMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), memberId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await admin();
    await requireOwner(context.supabase as unknown as SupabaseClient, context.userId, data.companyId);
    const member = await svc.from("company_members").select("user_id").eq("id", data.memberId).eq("company_id", data.companyId).maybeSingle();
    if (!member.data) throw new Error("Membre introuvable");
    const userId = (member.data as { user_id: string }).user_id;
    // La fiche salarié et l'historique des pointages restent : seul l'accès au compte est retiré.
    await svc.from("company_members").delete().eq("id", data.memberId).eq("company_id", data.companyId);
    await svc.from("employees").update({ user_id: null }).eq("company_id", data.companyId).eq("user_id", userId);
    await svc.from("external_workers").update({ user_id: null }).eq("company_id", data.companyId).eq("user_id", userId);
    return { ok: true };
  });

export const acceptInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ token: z.string().min(20).max(200) }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await admin();
    const res = await svc.rpc("accept_company_invitation", { _token_hash: await hashToken(data.token), _user: context.userId });
    const out = res.data as { ok?: boolean; reason?: string } | null;
    if (res.error || !out) throw new Error("Invitation impossible à valider pour le moment.");
    if (!out.ok) throw new Error(INVITATION_ERRORS[out.reason ?? ""] ?? "Ce lien d'invitation n'est pas valide.");
    return { ok: true };
  });

type Membership = { company_id: string; permissions: string[] };

/** Espace du salarié : null si le compte n'appartient à aucune équipe. */
export const getMyWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const svc = await admin();
    const m = await svc.from("company_members").select("company_id,permissions").eq("user_id", context.userId).maybeSingle();
    const mem = m.data as Membership | null;
    if (!mem) return null;
    const [company, emp, worker] = await Promise.all([
      svc.from("companies").select("name").eq("id", mem.company_id).maybeSingle(),
      svc.from("employees").select("id,name").eq("company_id", mem.company_id).eq("user_id", context.userId).maybeSingle(),
      svc.from("external_workers").select("display_name,project_ids,status").eq("company_id", mem.company_id).eq("user_id", context.userId).maybeSingle(),
    ]);
    const w = worker.data as { display_name: string; project_ids: string[]; status: string } | null;
    const activeWorker = w && w.status === "actif" ? w : null;
    const canSeeProjects = mem.permissions.includes("timesheets") || mem.permissions.includes("site_logs");
    let projectsQuery = svc.from("projects").select("id,name,code").eq("company_id", mem.company_id).order("name");
    if (activeWorker) projectsQuery = projectsQuery.in("id", activeWorker.project_ids.length ? activeWorker.project_ids : ["00000000-0000-0000-0000-000000000000"]);
    const projects = canSeeProjects ? await projectsQuery : { data: [] };
    return {
      companyName: (company.data as { name: string } | null)?.name ?? "",
      employeeName: (emp.data as { name: string } | null)?.name ?? activeWorker?.display_name ?? "",
      linked: Boolean(emp.data) || Boolean(activeWorker),
      external: Boolean(activeWorker),
      permissions: mem.permissions,
      projects: (projects.data ?? []) as Array<{ id: string; name: string; code: string | null }>,
    };
  });
