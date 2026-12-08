import type { SupabaseClient } from "@supabase/supabase-js";
import { getRequestHeader } from "@tanstack/react-start/server";

/** Client service (contourne la sécurité par ligne) : à n'utiliser qu'après une vérification explicite des droits. */
export async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

/** Vérifie que l'utilisateur est le dirigeant (propriétaire) de l'entreprise. */
export async function requireOwner(supabase: SupabaseClient, userId: string, companyId: string) {
  const { data } = await supabase.from("companies").select("id").eq("id", companyId).eq("owner_id", userId).maybeSingle();
  if (!data) throw new Error("Réservé au dirigeant de l'entreprise.");
}

type Membership = { company_id: string; permissions: string[] };
/** Contexte d'un salarié : entreprise, droits et fiche liée. Null s'il n'a pas le droit demandé. */
export async function myMembership(userId: string, needs: string) {
  const svc = await admin();
  const m = await svc.from("company_members").select("company_id,permissions").eq("user_id", userId).maybeSingle();
  const mem = m.data as Membership | null;
  if (!mem || !mem.permissions.includes(needs)) return null;
  const emp = await svc.from("employees").select("id,name").eq("company_id", mem.company_id).eq("user_id", userId).maybeSingle();
  const employee = emp.data as { id: string; name: string } | null;
  // Sous-traitant ou extra : même espace, limité aux chantiers qui lui sont attribués.
  const w = employee ? null : await svc.from("external_workers").select("id,display_name,project_ids,status").eq("company_id", mem.company_id).eq("user_id", userId).maybeSingle();
  const raw = w?.data as { id: string; display_name: string; project_ids: string[]; status: string } | null | undefined;
  const worker = raw && raw.status === "actif" ? { id: raw.id, name: raw.display_name, projectIds: raw.project_ids } : null;
  return { svc, companyId: mem.company_id, permissions: mem.permissions, employee, worker };
}

/** Sujet d'un pointage ou d'une photo : colonne et identifiant (salarié ou intervenant externe). */
export function subjectOf(ctx: { employee: { id: string } | null; worker: { id: string } | null }) {
  if (ctx.employee) return { col: "employee_id" as const, id: ctx.employee.id };
  if (ctx.worker) return { col: "worker_id" as const, id: ctx.worker.id };
  return null;
}

import type { Actor } from "./validation";

/** Rôle de l'utilisateur dans le circuit de validation : dirigeant, responsable d'équipe ou valideur final. */
export async function resolveActor(userId: string, companyId: string | undefined, supabase: SupabaseClient): Promise<Actor & { companyId: string; name: string }> {
  if (companyId) {
    const own = await supabase.from("companies").select("id").eq("id", companyId).eq("owner_id", userId).maybeSingle();
    if (own.data) return { userId, companyId, name: "", isOwner: true, isFinal: false, isManager: false };
  }
  const svc = await admin();
  const m = await svc.from("company_members").select("company_id,permissions").eq("user_id", userId).maybeSingle();
  const mem = m.data as { company_id: string; permissions: string[] } | null;
  const isManager = Boolean(mem?.permissions.includes("validator")), isFinal = Boolean(mem?.permissions.includes("final_validator"));
  if (!mem || (!isManager && !isFinal)) throw new Error("Réservé à la direction ou aux responsables désignés.");
  const emp = await svc.from("employees").select("name").eq("company_id", mem.company_id).eq("user_id", userId).maybeSingle();
  return { userId, companyId: mem.company_id, name: (emp.data as { name: string } | null)?.name ?? "", isOwner: false, isFinal, isManager };
}

/** Où part une nouvelle demande ? Chez le responsable de l'équipe du salarié (compte actif + droit de valider), sinon directement à la direction. Un responsable qui propose lui-même passe à la direction. */
export async function routeProposal(svc: SupabaseClient, companyId: string, employeeId: string | undefined) {
  const direct = { status: "pending_final" as const, reviewer_user_id: null as string | null };
  if (!employeeId) return direct;
  const me = await svc.from("employees").select("team_id").eq("id", employeeId).eq("company_id", companyId).maybeSingle();
  const teamId = (me.data as { team_id: string | null } | null)?.team_id;
  if (!teamId) return direct;
  const team = await svc.from("teams").select("leader_employee_id").eq("id", teamId).eq("company_id", companyId).maybeSingle();
  const leaderId = (team.data as { leader_employee_id: string | null } | null)?.leader_employee_id;
  if (!leaderId || leaderId === employeeId) return direct;
  const boss = await svc.from("employees").select("user_id").eq("id", leaderId).eq("company_id", companyId).maybeSingle();
  const bossUser = (boss.data as { user_id: string | null } | null)?.user_id;
  if (!bossUser) return direct;
  const mem = await svc.from("company_members").select("permissions").eq("user_id", bossUser).eq("company_id", companyId).maybeSingle();
  if (!(mem.data as { permissions: string[] } | null)?.permissions.includes("validator")) return direct;
  return { status: "pending_manager" as const, reviewer_user_id: bossUser };
}

export function siteOrigin(): string {
  const host = getRequestHeader("x-forwarded-host") ?? getRequestHeader("host");
  const proto = getRequestHeader("x-forwarded-proto") ?? "https";
  if (!host) throw new Error("Adresse du site introuvable");
  return `${proto}://${host}`;
}

export async function hashToken(token: string) {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(token).digest("hex");
}
