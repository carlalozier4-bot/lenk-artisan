import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin, requireOwner } from "./team.server";
import { computePayslip, mergeRateSets, readProfile, readSettings, type AbsenceKind, type PayInput, type Payslip, type RateSet, type Rates } from "./payroll";

type Ctx = { supabase: unknown; userId: string };
type DbRow = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0);
const uuid = z.string().uuid(), period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Période AAAA-MM.");
const ABS = ["conge_paye", "maladie", "accident_travail", "sans_solde", "ferie_chome", "intemperies", "autre_paye"] as const;
async function owner(context: Ctx, companyId: string) { await requireOwner(context.supabase as SupabaseClient, context.userId, companyId); return admin(); }
const monthEnd = (p: string) => { const [y, m] = p.split("-").map(Number) as [number, number]; return `${p}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`; };
async function assertYearOpen(svc: SupabaseClient, companyId: string, year: number) {
  const r = await svc.from("acc_lines").select("id").eq("company_id", companyId).eq("fiscal_year", year).not("valid_date", "is", null).limit(1);
  if (r.error) throw new Error("Vérification impossible, réessayez.");
  if ((r.data ?? []).length) throw new Error(`L'exercice ${year} est validé : la paie de cet exercice est figée.`);
}

/** Construit les données d'entrée du moteur pour un salarié et un mois, à partir de la base. */
/** Jeux de taux : ceux du code, remplacés par ceux saisis par l'administrateur de la plateforme à la même date d'effet. */
export async function loadRateSets(svc: SupabaseClient): Promise<RateSet[]> {
  const r = await svc.from("payroll_rate_sets").select("effective_from,label,verified_on,sources,rates").order("effective_from");
  if (r.error) throw new Error("Taux de paie indisponibles, réessayez.");
  return mergeRateSets(((r.data ?? []) as DbRow[]).map((x) => ({ from: String(x["effective_from"]), label: String(x["label"]), verifiedOn: String(x["verified_on"]), sources: Array.isArray(x["sources"]) ? (x["sources"] as unknown[]).map(String) : [], rates: (x["rates"] ?? {}) as Partial<Rates> })));
}
async function buildInput(svc: SupabaseClient, companyId: string, p: string, emp: DbRow, co: DbRow, rateSets: RateSet[]): Promise<PayInput> {
  const id = String(emp["id"]), year = Number(p.slice(0, 4)), from = `${p}-01`, to = monthEnd(p);
  const [ts, ab, al, prev] = await Promise.all([
    svc.from("timesheets").select("entry_date,hours,days").eq("company_id", companyId).eq("employee_id", id).gte("entry_date", from).lte("entry_date", to).limit(5000),
    svc.from("employee_absences").select("kind,start_date,end_date,days,maintien_pct").eq("company_id", companyId).eq("employee_id", id).lte("start_date", to).gte("end_date", from),
    svc.from("allowance_entries").select("worked_on,meal_amount,transport_amount,travel_amount").eq("company_id", companyId).eq("employee_id", id).gte("worked_on", from).lte("worked_on", to),
    svc.from("payslips").select("period,snapshot").eq("company_id", companyId).eq("employee_id", id).eq("status", "validated").gte("period", `${year}-01`).lt("period", p).order("period"),
  ]);
  for (const r of [ts, ab, al, prev]) if (r.error) throw new Error("Données de paie indisponibles, réessayez.");
  const slips = ((prev.data ?? []) as { period: string; snapshot: Payslip }[]);
  const cumul = { gross: 0, netTaxable: 0, hsExempt: 0, cpAcquired: 0, cpTaken: 0 };
  for (const s of slips) { cumul.gross += num(s.snapshot.gross); cumul.netTaxable += num(s.snapshot.netTaxable); cumul.hsExempt += s.snapshot.earnings.filter((l) => /supplémentaires/i.test(l.label)).reduce((t, l) => t + l.amount, 0); }
  // Compteur de congés : année de référence 1er juin → 31 mai ; on repart du dernier bulletin validé de la même période de référence.
  const refStart = Number(p.slice(5)) >= 6 ? `${year}-06` : `${year - 1}-06`;
  const last = [...slips].reverse().find((s) => s.period >= refStart);
  if (last) { cumul.cpAcquired = num(last.snapshot.conges?.acquired); cumul.cpTaken = num(last.snapshot.conges?.taken); }
  return {
    period: p, employer: { name: String(co["name"] ?? ""), siret: String(co["siret"] ?? ""), address: String(co["address"] ?? "") },
    employee: { id, name: String(emp["name"] ?? ""), payMode: String(emp["pay_mode"]) === "daily" ? "daily" : "hourly", payRate: num(emp["pay_rate"]), ...readProfile(emp["details"]) },
    settings: readSettings(co["payroll_settings"]), rateSets,
    timesheets: ((ts.data ?? []) as DbRow[]).map((t) => ({ date: String(t["entry_date"]), hours: num(t["hours"]), days: num(t["days"]) })),
    absences: ((ab.data ?? []) as DbRow[]).map((a) => ({ kind: String(a["kind"]) as AbsenceKind, start: String(a["start_date"]), end: String(a["end_date"]), days: num(a["days"]), maintienPct: num(a["maintien_pct"]) })),
    allowances: ((al.data ?? []) as DbRow[]).map((a) => ({ date: String(a["worked_on"]), meal: num(a["meal_amount"]), transport: num(a["transport_amount"]), travel: num(a["travel_amount"]) })),
    cumul,
  };
}
async function company(svc: SupabaseClient, id: string) {
  const c = await svc.from("companies").select("id,name,siret,address,payroll_settings").eq("id", id).maybeSingle();
  if (c.error || !c.data) throw new Error("Entreprise introuvable.");
  return c.data as DbRow;
}

/** Tout l'onglet Paie pour un mois : salariés, absences, bulletins enregistrés et calcul en direct pour les salariés sans bulletin validé. */
export const getPayroll = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, period }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context as unknown as Ctx, data.companyId), co = await company(svc, data.companyId), year = data.period.slice(0, 4), rateSets = await loadRateSets(svc);
    const [em, ab, ps] = await Promise.all([
      svc.from("employees").select("id,name,pay_mode,pay_rate,employer_rate,details,social_security_number,birth_date,birth_place,address,postal_code,city,contract_type,hire_date,contract_end_date").eq("company_id", data.companyId).neq("worker_status", "independant").order("name").limit(500),
      svc.from("employee_absences").select("id,employee_id,kind,start_date,end_date,days,maintien_pct,note").eq("company_id", data.companyId).gte("end_date", `${year}-01-01`).lte("start_date", `${year}-12-31`).order("start_date"),
      svc.from("payslips").select("id,employee_id,period,status,snapshot,correction_note,validated_at").eq("company_id", data.companyId).eq("period", data.period),
    ]);
    for (const r of [em, ab, ps]) if (r.error) throw new Error("Paie indisponible, réessayez.");
    const saved = new Map(((ps.data ?? []) as DbRow[]).map((r) => [String(r["employee_id"]), r]));
    const employees = await Promise.all(((em.data ?? []) as DbRow[]).map(async (e) => {
      const s = saved.get(String(e["id"])), profile = readProfile(e["details"]);
      let live: Payslip | null = null;
      if (!s || s["status"] !== "validated") live = computePayslip(await buildInput(svc, data.companyId, data.period, e, co, rateSets));
      const t = (k: string) => String(e[k] ?? "");
      return { id: String(e["id"]), name: String(e["name"]), payMode: String(e["pay_mode"]), payRate: num(e["pay_rate"]), profile, live,
        identity: { employeeId: String(e["id"]), name: String(e["name"]), ssn: t("social_security_number") || profile.ssn, birthDate: t("birth_date"), birthPlace: t("birth_place"), address: t("address"), postalCode: t("postal_code"), city: t("city"), contractType: t("contract_type"), hireDate: t("hire_date") || profile.hireDate, contractEndDate: t("contract_end_date") },
        payslip: s ? { id: String(s["id"]), status: String(s["status"]) as "draft" | "validated", snapshot: s["snapshot"] as Payslip, correctionNote: String(s["correction_note"] ?? ""), validatedAt: (s["validated_at"] as string | null) ?? null } : null };
    }));
    return { rateSets, settings: readSettings(co["payroll_settings"]), employer: { name: String(co["name"]), siret: String(co["siret"] ?? ""), address: String(co["address"] ?? "") }, employees,
      absences: ((ab.data ?? []) as DbRow[]).map((a) => ({ id: String(a["id"]), employeeId: String(a["employee_id"]), kind: String(a["kind"]) as AbsenceKind, start: String(a["start_date"]), end: String(a["end_date"]), days: num(a["days"]), maintienPct: num(a["maintien_pct"]), note: String(a["note"] ?? "") })) };
  });

const settingsSchema = z.object({ ape: z.string().max(10), convention: z.string().max(120), urssaf: z.string().max(40), atRate: z.number().min(0).max(30), caisseConges: z.boolean(), btp: z.boolean(), versementMobilite: z.number().min(0).max(5), formationRate: z.number().min(0).max(2), prevoyanceSal: z.number().min(0).max(20), prevoyanceEmp: z.number().min(0).max(20), mutuelleSal: z.number().min(0).max(2000), mutuelleEmp: z.number().min(0).max(2000), heuresSupDeduction: z.boolean(), prevoyanceAuto: z.boolean(), caisseCongesRate: z.number().min(0).max(40), intemperiesRate: z.number().min(0).max(5), effectif50: z.boolean(), payDay: z.number().int().min(0).max(31), mensualisation: z.boolean(), heuresCompl33: z.boolean().default(false), extra: z.array(z.object({ label: z.string().max(80), rateSal: z.number().min(0).max(30), rateEmp: z.number().min(0).max(30) })).max(10) });
export const savePayrollSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, settings: settingsSchema }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context as unknown as Ctx, data.companyId);
    const r = await svc.from("companies").update({ payroll_settings: data.settings }).eq("id", data.companyId);
    if (r.error) throw new Error("Paramètres de paie non enregistrés.");
    return { ok: true };
  });

export const saveEmployeePayProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, employeeId: uuid, category: z.enum(["ouvrier", "etam", "cadre"]), emploi: z.string().max(80), coefficient: z.string().max(20), hireDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/), pasRate: z.number().min(0).max(100), ssn: z.string().regex(/^[0-9AB ]{0,21}$/, "Numéro de sécurité sociale invalide."), weeklyHours: z.number().min(1).max(35).default(35), primeAssiduite: z.number().min(0).max(5000).default(0), contract: z.enum(["cdi", "cdd", "apprenti", "professionnalisation"]).default("cdi"), adjustments: z.array(z.object({ period: z.string().regex(/^\d{4}-\d{2}$/), label: z.string().trim().min(2).max(120), amount: z.number().positive().max(1000000), kind: z.enum(["soumis", "non_soumis", "retenue"]) })).max(60).default([]) }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context as unknown as Ctx, data.companyId);
    const e = await svc.from("employees").select("details").eq("company_id", data.companyId).eq("id", data.employeeId).maybeSingle();
    if (e.error || !e.data) throw new Error("Salarié introuvable.");
    const details = { ...((e.data as DbRow)["details"] as object ?? {}), payroll: { category: data.category, emploi: data.emploi, coefficient: data.coefficient, hireDate: data.hireDate, pasRate: data.pasRate, ssn: data.ssn.trim(), weeklyHours: data.weeklyHours, primeAssiduite: data.primeAssiduite, contract: data.contract, adjustments: data.adjustments } };
    const u = await svc.from("employees").update({ details }).eq("company_id", data.companyId).eq("id", data.employeeId);
    if (u.error) throw new Error("Fiche salarié non enregistrée.");
    return { ok: true };
  });

async function assertNoValidated(svc: SupabaseClient, companyId: string, employeeId: string, start: string, end: string) {
  const r = await svc.from("payslips").select("period").eq("company_id", companyId).eq("employee_id", employeeId).eq("status", "validated").gte("period", start.slice(0, 7)).lte("period", end.slice(0, 7)).limit(1);
  if (r.error) throw new Error("Vérification impossible, réessayez.");
  if ((r.data ?? []).length) throw new Error(`Le bulletin de ${(r.data![0] as { period: string }).period} est validé : rouvrez-le avant de modifier une absence de cette période.`);
}
export const saveAbsence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, employeeId: uuid, kind: z.enum(ABS), start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), days: z.number().positive().max(366), maintienPct: z.number().min(0).max(100), note: z.string().max(200) }).refine((d) => d.end >= d.start, "La fin précède le début.").parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context as unknown as Ctx, data.companyId);
    await assertNoValidated(svc, data.companyId, data.employeeId, data.start, data.end);
    const r = await svc.from("employee_absences").insert({ company_id: data.companyId, employee_id: data.employeeId, kind: data.kind, start_date: data.start, end_date: data.end, days: data.days, maintien_pct: data.maintienPct, note: data.note });
    if (r.error) throw new Error("Absence non enregistrée.");
    return { ok: true };
  });
export const deleteAbsence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, id: uuid }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context as unknown as Ctx, data.companyId);
    const a = await svc.from("employee_absences").select("employee_id,start_date,end_date").eq("company_id", data.companyId).eq("id", data.id).maybeSingle();
    if (a.error || !a.data) throw new Error("Absence introuvable.");
    const x = a.data as DbRow; await assertNoValidated(svc, data.companyId, String(x["employee_id"]), String(x["start_date"]), String(x["end_date"]));
    const r = await svc.from("employee_absences").delete().eq("company_id", data.companyId).eq("id", data.id);
    if (r.error) throw new Error("Absence non supprimée.");
    return { ok: true };
  });

/** Calcule et enregistre les bulletins du mois en brouillon (les bulletins validés ne sont pas touchés). */
export const generatePayslips = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, period, employeeId: uuid.optional() }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context as unknown as Ctx, data.companyId), co = await company(svc, data.companyId), rateSets = await loadRateSets(svc);
    await assertYearOpen(svc, data.companyId, Number(data.period.slice(0, 4)));
    let q = svc.from("employees").select("id,name,pay_mode,pay_rate,details").eq("company_id", data.companyId).neq("worker_status", "independant").limit(500);
    if (data.employeeId) q = q.eq("id", data.employeeId);
    const em = await q; if (em.error) throw new Error("Salariés indisponibles.");
    const ex = await svc.from("payslips").select("employee_id,status").eq("company_id", data.companyId).eq("period", data.period);
    if (ex.error) throw new Error("Bulletins indisponibles.");
    const validated = new Set(((ex.data ?? []) as DbRow[]).filter((r) => r["status"] === "validated").map((r) => String(r["employee_id"])));
    let n = 0;
    for (const e of (em.data ?? []) as DbRow[]) {
      if (validated.has(String(e["id"]))) continue;
      const s = computePayslip(await buildInput(svc, data.companyId, data.period, e, co, rateSets));
      if (s.gross <= 0 && s.exemptTotal <= 0 && !s.informative.length) continue;
      const r = await svc.from("payslips").upsert({ company_id: data.companyId, employee_id: String(e["id"]), period: data.period, status: "draft", snapshot: s, gross: s.gross, net_to_pay: s.netToPay, employer_cost: s.employerCost }, { onConflict: "company_id,employee_id,period" });
      if (r.error) throw new Error("Bulletin non enregistré.");
      n++;
    }
    return { generated: n };
  });

export const validatePayslip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, id: uuid }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context as unknown as Ctx, data.companyId);
    const p = await svc.from("payslips").select("period,status,snapshot").eq("company_id", data.companyId).eq("id", data.id).maybeSingle();
    if (p.error || !p.data) throw new Error("Bulletin introuvable.");
    const row = p.data as DbRow; if (row["status"] === "validated") return { ok: true };
    if ((row["snapshot"] as Payslip).stale) throw new Error("Les taux de cette année ne sont pas encore chargés dans LENK OS : validation impossible tant qu'ils ne sont pas mis à jour. Une fois les taux chargés, cliquez sur « Calculer les bulletins du mois ».");
    await assertYearOpen(svc, data.companyId, Number(String(row["period"]).slice(0, 4)));
    const r = await svc.from("payslips").update({ status: "validated", validated_at: new Date().toISOString(), validated_by: (context as unknown as Ctx).userId }).eq("company_id", data.companyId).eq("id", data.id);
    if (r.error) throw new Error("Validation impossible.");
    return { ok: true };
  });

/** Rouvre un bulletin validé (correction demandée par le comptable) : motif obligatoire, bulletin recalculé au prochain « Calculer ». */
export const reopenPayslip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, id: uuid, note: z.string().trim().min(5, "Indiquez le motif de la correction.").max(300) }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context as unknown as Ctx, data.companyId);
    const p = await svc.from("payslips").select("period").eq("company_id", data.companyId).eq("id", data.id).maybeSingle();
    if (p.error || !p.data) throw new Error("Bulletin introuvable.");
    await assertYearOpen(svc, data.companyId, Number(String((p.data as DbRow)["period"]).slice(0, 4)));
    const r = await svc.from("payslips").update({ status: "draft", validated_at: null, validated_by: null, correction_note: data.note }).eq("company_id", data.companyId).eq("id", data.id);
    if (r.error) throw new Error("Réouverture impossible.");
    return { ok: true };
  });

/** Correction manuelle d'un bulletin brouillon (ex. consigne du comptable) : ajustement du PAS, d'une ligne ou du net. */
export const adjustPayslip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, id: uuid, snapshot: z.record(z.string(), z.unknown()), note: z.string().trim().min(5).max(300) }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context as unknown as Ctx, data.companyId);
    const s = data.snapshot as unknown as Payslip;
    if (!Array.isArray(s.earnings) || !Array.isArray(s.contributions)) throw new Error("Bulletin invalide.");
    const r = await svc.from("payslips").update({ snapshot: s, gross: s.gross, net_to_pay: s.netToPay, employer_cost: s.employerCost, correction_note: data.note }).eq("company_id", data.companyId).eq("id", data.id).eq("status", "draft");
    if (r.error) throw new Error("Correction non enregistrée (bulletin validé ?).");
    return { ok: true };
  });

export const deleteDraftPayslip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, id: uuid }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context as unknown as Ctx, data.companyId);
    const r = await svc.from("payslips").delete().eq("company_id", data.companyId).eq("id", data.id).eq("status", "draft");
    if (r.error) throw new Error("Suppression impossible.");
    return { ok: true };
  });

/** Données du dossier « paie & obligations » d'un exercice (bulletins, fiches salariés, mois pointés). */
export const getPayrollDossier = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, year: z.number().int().min(2000).max(2100) }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context as unknown as Ctx, data.companyId), co = await company(svc, data.companyId), y = data.year, rateSets = await loadRateSets(svc);
    const [ps, em, ts, ab, lk] = await Promise.all([
      svc.from("payslips").select("employee_id,period,status,snapshot").eq("company_id", data.companyId).gte("period", `${y}-01`).lte("period", `${y}-12`).order("period"),
      svc.from("employees").select("id,name,details").eq("company_id", data.companyId).limit(500),
      svc.from("timesheets").select("employee_id,entry_date,hours,days").eq("company_id", data.companyId).gte("entry_date", `${y}-01-01`).lte("entry_date", `${y}-12-31`).limit(20000),
      svc.from("employee_absences").select("id").eq("company_id", data.companyId).gte("end_date", `${y}-01-01`).lte("start_date", `${y}-12-31`),
      svc.from("acc_lines").select("id").eq("company_id", data.companyId).eq("fiscal_year", y).not("valid_date", "is", null).limit(1),
    ]);
    for (const r of [ps, em, ts, ab, lk]) if (r.error) throw new Error("Dossier de paie indisponible, réessayez.");
    const names = new Map(((em.data ?? []) as DbRow[]).map((e) => [String(e["id"]), String(e["name"])]));
    const months = new Map<string, Set<string>>();
    for (const t of (ts.data ?? []) as DbRow[]) if (num(t["hours"]) > 0 || num(t["days"]) > 0) { const k = String(t["entry_date"]).slice(0, 7); months.set(k, (months.get(k) ?? new Set()).add(String(t["employee_id"] ?? ""))); }
    return {
      year: y, rateSets, settings: readSettings(co["payroll_settings"]), yearValidated: (lk.data ?? []).length > 0, company: { name: String(co["name"]), siret: String(co["siret"] ?? "") },
      slips: ((ps.data ?? []) as DbRow[]).map((r) => ({ employeeId: String(r["employee_id"]), name: names.get(String(r["employee_id"])) ?? "Salarié supprimé", period: String(r["period"]), status: String(r["status"]) as "draft" | "validated", snapshot: r["snapshot"] as Payslip })),
      employees: ((em.data ?? []) as DbRow[]).map((e) => { const p = readProfile(e["details"]); return { id: String(e["id"]), name: String(e["name"]), ssn: p.ssn, emploi: p.emploi, hireDate: p.hireDate, pasRate: p.pasRate }; }),
      workedMonths: [...months.entries()].sort().map(([period, s]) => ({ period, employees: s.size })), absencesWithoutPayslip: 0, absenceCount: (ab.data ?? []).length,
    };
  });
