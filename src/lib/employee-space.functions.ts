import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "./team.server";
import type { SafetyItem } from "./employee-safety";

/** Fiche salarié liée au compte connecté (jamais celle d'un autre). */
async function myEmployee(userId: string) {
  const svc = await admin();
  const m = await svc.from("company_members").select("company_id").eq("user_id", userId).maybeSingle();
  const companyId = (m.data as { company_id: string } | null)?.company_id;
  if (!companyId) return null;
  const e = await svc.from("employees").select("id,name,employment_status").eq("company_id", companyId).eq("user_id", userId).maybeSingle();
  const emp = e.data as { id: string; name: string; employment_status: string | null } | null;
  if (!emp || emp.employment_status === "parti") return null;
  return { svc, companyId, employeeId: emp.id };
}

/** Équipements et habilitations du salarié, à signer depuis son espace. */
export const getMySafety = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const me = await myEmployee(context.userId);
    if (!me) return [] as Pick<SafetyItem, "id" | "habilitation_title" | "habilitation_expires_on" | "epi_name" | "ce_standard" | "epi_assigned_on" | "epi_next_check_on" | "signed_on" | "signed_via">[];
    const r = await me.svc.from("employee_safety_items").select("id,habilitation_title,habilitation_expires_on,epi_name,ce_standard,epi_assigned_on,epi_next_check_on,signed_on,signed_via").eq("company_id", me.companyId).eq("employee_id", me.employeeId).order("created_at", { ascending: true });
    if (r.error) throw new Error("Suivi sécurité indisponible");
    return (r.data ?? []) as Pick<SafetyItem, "id" | "habilitation_title" | "habilitation_expires_on" | "epi_name" | "ce_standard" | "epi_assigned_on" | "epi_next_check_on" | "signed_on" | "signed_via">[];
  });

/** Le salarié signe sa propre ligne : date et heure posées par le serveur, impossible de signer pour un autre. */
export const signMySafetyItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid(), confirm: z.literal(true, { errorMap: () => ({ message: "Cochez la case pour confirmer." }) }) }).parse(v))
  .handler(async ({ data, context }) => {
    const me = await myEmployee(context.userId);
    if (!me) throw new Error("Votre fiche salarié n’est pas liée à ce compte.");
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
    const r = await me.svc.from("employee_safety_items").update({ signed_on: today, signed_via: "espace", signed_at: new Date().toISOString() }).eq("company_id", me.companyId).eq("employee_id", me.employeeId).eq("id", data.id).is("signed_on", null).select("id").maybeSingle();
    if (r.error) throw new Error("Signature non enregistrée, réessayez.");
    if (!r.data) throw new Error("Cette ligne est déjà signée ou n’existe plus.");
    return { signedOn: today };
  });

export type MyPlanningItem = { id: string; name: string; address: string; start: string | null; end: string | null; status: string };
/** Chantiers du salarié connecté : affectations personnelles, ancienne affectation individuelle et équipe. Aucun budget, client ni collègue n'est renvoyé. */
export const getMyPlanning = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const me = await myEmployee(context.userId);
    if (!me) {
      // Sous-traitant ou extra : les chantiers qui lui sont attribués sur sa fiche, avec les dates du chantier.
      const svc = await admin();
      const m = await svc.from("company_members").select("company_id").eq("user_id", context.userId).maybeSingle();
      const companyId = (m.data as { company_id: string } | null)?.company_id;
      if (!companyId) return [] as MyPlanningItem[];
      const w = await svc.from("external_workers").select("project_ids,status").eq("company_id", companyId).eq("user_id", context.userId).maybeSingle();
      const ws = w.data as { project_ids: string[] | null; status: string } | null;
      if (!ws || ws.status !== "actif" || !ws.project_ids?.length) return [] as MyPlanningItem[];
      const px = await svc.from("projects").select("id,name,address,start_date,end_date,status").eq("company_id", companyId).neq("status", "Clôturé").in("id", ws.project_ids).limit(500);
      if (px.error) throw new Error("Planning indisponible");
      return ((px.data ?? []) as { id: string; name: string; address: string | null; start_date: string | null; end_date: string | null; status: string }[]).map((r) => ({ id: r.id, name: r.name, address: r.address ?? "", start: r.start_date, end: r.end_date, status: r.status }) satisfies MyPlanningItem);
    }
    const e = await me.svc.from("employees").select("team_id").eq("company_id", me.companyId).eq("id", me.employeeId).maybeSingle();
    const teamId = (e.data as { team_id: string | null } | null)?.team_id ?? null;
    const a = await me.svc.from("project_assignments").select("project_id,start_date,end_date").eq("company_id", me.companyId).eq("employee_id", me.employeeId).limit(2000);
    if (a.error) throw new Error("Planning indisponible");
    const mine = new Map(((a.data ?? []) as { project_id: string; start_date: string | null; end_date: string | null }[]).map((r) => [r.project_id, r]));
    const filters = [`assigned_employee_id.eq.${me.employeeId}`, ...(teamId ? [`assigned_team_id.eq.${teamId}`] : []), ...(mine.size ? [`id.in.(${[...mine.keys()].join(",")})`] : [])];
    const p = await me.svc.from("projects").select("id,name,address,start_date,end_date,status").eq("company_id", me.companyId).neq("status", "Clôturé").or(filters.join(",")).limit(500);
    if (p.error) throw new Error("Planning indisponible");
    return ((p.data ?? []) as { id: string; name: string; address: string | null; start_date: string | null; end_date: string | null; status: string }[]).map((r) => {
      const own = mine.get(r.id);
      return { id: r.id, name: r.name, address: r.address ?? "", start: own?.start_date || r.start_date, end: own?.end_date || r.end_date, status: r.status } satisfies MyPlanningItem;
    });
  });
