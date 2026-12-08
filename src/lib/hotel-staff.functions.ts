import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { myMembership } from "./team.server";
import type { HotelDb } from "./hotel-persist";
import { can, roleOfTrade, type StaffRole } from "./hotel-roles";
import { loadBoard } from "./hotel-payments.server";
import { guestAccess } from "./hotel-payments";

/**
 * Espace équipe (LENK OS Hôtellerie) : accueil, ménage, maintenance. Le salarié voit les ménages à faire, les
 * arrivées et les départs des prochains jours, et peut pointer une intervention (en cours, conforme, à reprendre).
 * Accès vérifié explicitement (droit « immo_collab », clé interne héritée du socle) avant toute lecture par le client service.
 * Aucune donnée financière (prix, commissions) n'est renvoyée au salarié.
 */
type Obj = Record<string, string | number | boolean | null>;
const STAFF_PERMISSION = "immo_collab";

async function staff(userId: string) {
  const m = await myMembership(userId, STAFF_PERMISSION);
  if (!m)
    throw new Error(
      "Votre compte n'a pas accès à l'espace équipe. Demandez-le à votre établissement.",
    );
  let role: StaffRole = "tout";
  if (m.worker) {
    const w = await m.svc.from("external_workers").select("trade").eq("id", m.worker.id).maybeSingle();
    role = roleOfTrade((w.data as { trade: string } | null)?.trade ?? "");
  }
  return {
    s: m.svc as unknown as HotelDb,
    companyId: m.companyId,
    employeeName: m.employee?.name ?? m.worker?.name ?? "",
    role,
  };
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

export const getMyHotelDay = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { s, companyId, employeeName, role } = await staff(context.userId);
    const today = new Date();
    const from = iso(new Date(today.getTime() - 86_400_000));
    const to = iso(new Date(today.getTime() + 7 * 86_400_000));
    const [company, units, tasks, arrivals, departures] = await Promise.all([
      s.from("companies").select("name").eq("id", companyId).single(),
      s
        .from("hotel_units")
        .select("id,code,name,capacity")
        .eq("company_id", companyId)
        .eq("active", true)
        .order("code"),
      s
        .from("hotel_housekeeping")
        .select("id,unit_id,planned_on,kind,time_slot,linen,status,restock_notes,staff")
        .eq("company_id", companyId)
        .gte("planned_on", from)
        .lte("planned_on", to)
        .order("planned_on"),
      s
        .from("hotel_bookings")
        .select("id,ref,unit_id,guest_name,arrival,departure,adults,children,notes,status,expected_arrival")
        .eq("company_id", companyId)
        .gte("arrival", iso(today))
        .lte("arrival", to)
        .not("status", "in", '("Annulée","No-show")')
        .order("arrival"),
      s
        .from("hotel_bookings")
        .select("id,ref,unit_id,guest_name,arrival,departure,status")
        .eq("company_id", companyId)
        .gte("departure", iso(today))
        .lte("departure", to)
        .not("status", "in", '("Annulée","No-show")')
        .order("departure"),
    ]);
    for (const r of [company, units, tasks, arrivals, departures])
      if (r.error) throw new Error(r.error.message);
    // Paiement reçu ou non (jamais le montant) : l'accueil ne remet pas les clés d'un séjour impayé.
    let paid = new Map<string, boolean>();
    if (can(role, "arrivals")) {
      const { rows } = await loadBoard(s, companyId);
      paid = new Map(rows.map((r) => [r.id, guestAccess(r.plan.state) === "complet"]));
    }
    const names = can(role, "guestNames");
    const issues = can(role, "issues")
      ? await s.from("hotel_issues").select("id,unit_id,title,details,priority,status,reported_by,created_at").eq("company_id", companyId).neq("status", "Résolu").order("created_at", { ascending: false }).limit(50)
      : { data: [] };
    return {
      role: role as StaffRole,
      companyName: String(company.data?.name ?? ""),
      employeeName,
      units: units.data ?? [],
      tasks: can(role, "tasks") ? (tasks.data ?? []) : [],
      arrivals: can(role, "arrivals") ? ((arrivals.data ?? []) as Obj[]).map((b) => ({ ...b, notes: "", payment_ok: paid.get(String(b["id"])) ?? false })) : [],
      departures: can(role, "departures") ? ((departures.data ?? []) as Obj[]).map((b) => (names ? b : { ...b, guest_name: "" })) : [],
      issues: (issues.data ?? []) as Obj[],
    };
  });

export const setHousekeepingStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["À faire", "En cours", "Conforme", "À reprendre"]),
        note: z.string().max(1000).optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const { s, companyId, employeeName, role } = await staff(context.userId);
    if (!can(role, "tasks")) throw new Error("Votre espace ne permet pas de modifier les ménages.");
    const patch: Record<string, string> = { status: data.status };
    if (data.note !== undefined) patch["restock_notes"] = data.note;
    if (employeeName) patch["staff"] = employeeName;
    const { error } = await s
      .from("hotel_housekeeping")
      .update(patch)
      .eq("company_id", companyId)
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const issueSchema = z.object({ unitId: z.string().uuid().nullable(), title: z.string().trim().min(1, "Décrivez le problème.").max(200), details: z.string().trim().max(2000).default(""), priority: z.enum(["Normal", "Urgent"]).default("Normal") });
/** Signalement d'un problème (panne, casse, manque) par n'importe quel intervenant. */
export const reportIssue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => issueSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { s, companyId, employeeName } = await staff(context.userId);
    const { error } = await s.from("hotel_issues").insert({ company_id: companyId, unit_id: data.unitId, title: data.title, details: data.details, priority: data.priority, reported_by: employeeName });
    if (error) throw new Error("Signalement non enregistré.");
    return { ok: true };
  });

/** Prise en charge ou résolution d'une panne (maintenance et équipe complète). */
export const setIssueStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid(), status: z.enum(["En cours", "Résolu"]) }).parse(v))
  .handler(async ({ data, context }) => {
    const { s, companyId, employeeName, role } = await staff(context.userId);
    if (!can(role, "fixIssues")) throw new Error("Votre espace ne permet pas de traiter les pannes.");
    const { error } = await s.from("hotel_issues").update({ status: data.status, resolved_by: data.status === "Résolu" ? employeeName : "", resolved_at: data.status === "Résolu" ? new Date().toISOString() : null }).eq("company_id", companyId).eq("id", data.id);
    if (error) throw new Error("Statut non modifié.");
    return { ok: true };
  });

/** Profil de l'intervenant : ses coordonnées modifiables par lui-même. Un salarié voit son nom ; ses coordonnées sont tenues par la direction. */
export const getMyStaffProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const m = await myMembership(context.userId, STAFF_PERMISSION);
    if (!m) throw new Error("Votre compte n'a pas accès à l'espace équipe.");
    if (!m.worker) return { editable: false as const, name: m.employee?.name ?? "", phone: "", email: "", emergencyName: "", emergencyPhone: "", notes: "", trade: "" };
    const w = await m.svc.from("external_workers").select("display_name,trade,phone,email,emergency_name,emergency_phone,notes").eq("id", m.worker.id).maybeSingle();
    const x = (w.data ?? {}) as Record<string, string>;
    return { editable: true as const, name: x["display_name"] ?? "", phone: x["phone"] ?? "", email: x["email"] ?? "", emergencyName: x["emergency_name"] ?? "", emergencyPhone: x["emergency_phone"] ?? "", notes: x["notes"] ?? "", trade: x["trade"] ?? "" };
  });

export const saveMyStaffProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ phone: z.string().trim().max(40), email: z.string().trim().max(200).refine((e) => e === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e), "E-mail invalide."), emergencyName: z.string().trim().max(100), emergencyPhone: z.string().trim().max(40), notes: z.string().trim().max(1000) }).parse(v))
  .handler(async ({ data, context }) => {
    const m = await myMembership(context.userId, STAFF_PERMISSION);
    if (!m?.worker) throw new Error("Profil non modifiable ici : voyez votre responsable.");
    const u = await m.svc.from("external_workers").update({ phone: data.phone, email: data.email, emergency_name: data.emergencyName, emergency_phone: data.emergencyPhone, notes: data.notes }).eq("id", m.worker.id).eq("company_id", m.companyId);
    if (u.error) throw new Error("Profil non enregistré.");
    return { ok: true };
  });
