import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin, requireOwner } from "./team.server";
import { bareme } from "./mileage";

type Ctx = { supabase: unknown; userId: string };
const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Période AAAA-MM.");
const r2 = (n: number) => Math.round(n * 100) / 100;
const nextMonth = (p: string) => {
  const [y, m] = p.split("-").map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
};

export type PayExtra = {
  employeeId: string;
  negotiatorId: string;
  name: string;
  status: "salarie" | "independant";
  commissionHt: number;
  deals: number;
  km: number;
  ownVehicle: boolean;
  cv: number | null;
  ikAmount: number;
  applied: boolean;
};

async function compute(svc: SupabaseClient, companyId: string, p: string): Promise<PayExtra[]> {
  const year = p.slice(0, 4),
    start = `${p}-01`,
    end = nextMonth(p);
  const [neg, tx, trips] = await Promise.all([
    svc
      .from("immo_negotiators")
      .select("id,name,employee_id")
      .eq("company_id", companyId)
      .not("employee_id", "is", null),
    svc
      .from("immo_transactions")
      .select("negotiator_id,commission_ht,act_date,status")
      .eq("company_id", companyId)
      .gte("act_date", start)
      .lt("act_date", end),
    svc
      .from("immo_trips")
      .select("negotiator_id,trip_date,km")
      .eq("company_id", companyId)
      .gte("trip_date", `${year}-01-01`)
      .lt("trip_date", end),
  ]);
  const negs = (neg.data ?? []) as { id: string; name: string; employee_id: string }[];
  const emp = await svc
    .from("employees")
    .select("id,name,worker_status,own_vehicle,vehicle_cv,vehicle_electric,details")
    .eq("company_id", companyId)
    .in(
      "id",
      negs.map((n) => n.employee_id),
    );
  const em = new Map(
    ((emp.data ?? []) as Record<string, unknown>[]).map((e) => [String(e["id"]), e]),
  );
  return negs.flatMap((n) => {
    const e = em.get(n.employee_id);
    if (!e) return [];
    const status = e["worker_status"] === "independant" ? "independant" : "salarie";
    const mine = (
      (tx.data ?? []) as { negotiator_id: string | null; commission_ht: number | string }[]
    ).filter((t) => t.negotiator_id === n.id);
    const tr = (
      (trips.data ?? []) as { negotiator_id: string; trip_date: string; km: number | string }[]
    ).filter((t) => t.negotiator_id === n.id);
    const kmMonth = tr.filter((t) => t.trip_date >= start).reduce((s, t) => s + Number(t.km), 0);
    const kmBefore = tr.filter((t) => t.trip_date < start).reduce((s, t) => s + Number(t.km), 0);
    const own = Boolean(e["own_vehicle"]),
      cv = e["vehicle_cv"] ? Number(e["vehicle_cv"]) : null;
    const el = Boolean(e["vehicle_electric"]);
    const ik = own && cv ? r2(bareme(kmBefore + kmMonth, cv, el) - bareme(kmBefore, cv, el)) : 0;
    const adj =
      (e["details"] as { payroll?: { adjustments?: { period: string; label: string }[] } } | null)
        ?.payroll?.adjustments ?? [];
    return [
      {
        employeeId: n.employee_id,
        negotiatorId: n.id,
        name: String(e["name"] ?? n.name),
        status,
        commissionHt: r2(mine.reduce((s, t) => s + Number(t.commission_ht), 0)),
        deals: mine.length,
        km: r2(kmMonth),
        ownVehicle: own,
        cv,
        ikAmount: ik,
        applied: adj.some((a) => a.period === p && a.label.startsWith("Commission")),
      },
    ];
  });
}

/** Commissions, rétrocessions et indemnités kilométriques du mois, par collaborateur relié à un négociateur. */
export const getImmoPayExtras = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), period }).parse(v))
  .handler(async ({ data, context }) => {
    const c = context as unknown as Ctx;
    await requireOwner(c.supabase as SupabaseClient, c.userId, data.companyId);
    return compute(await admin(), data.companyId, data.period);
  });

/** Reporte sur la fiche de paie du salarié : commission (soumise) et indemnités km (non soumises). */
export const applyImmoPayExtras = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: z.string().uuid(), period, employeeId: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const c = context as unknown as Ctx;
    await requireOwner(c.supabase as SupabaseClient, c.userId, data.companyId);
    const svc = await admin();
    const row = (await compute(svc, data.companyId, data.period)).find(
      (r) => r.employeeId === data.employeeId,
    );
    if (!row)
      throw new Error(
        "Collaborateur non relié à un négociateur : reliez-le dans la fiche du négociateur.",
      );
    if (row.status !== "salarie")
      throw new Error("Un indépendant n'a pas de bulletin : utilisez le relevé de rétrocession.");
    const e = await svc
      .from("employees")
      .select("details")
      .eq("company_id", data.companyId)
      .eq("id", data.employeeId)
      .maybeSingle();
    const details = ((e.data as { details?: Record<string, unknown> } | null)?.details ??
      {}) as Record<string, unknown>;
    const payroll = (details["payroll"] ?? {}) as Record<string, unknown>;
    const old = (Array.isArray(payroll["adjustments"]) ? payroll["adjustments"] : []) as {
      period: string;
      label: string;
    }[];
    const keep = old.filter(
      (a) =>
        !(
          a.period === data.period &&
          (a.label.startsWith("Commission") || a.label.startsWith("Indemnités kilométriques"))
        ),
    );
    const add: { period: string; label: string; amount: number; kind: string }[] = [];
    if (row.commissionHt > 0)
      add.push({
        period: data.period,
        label: `Commission ventes/locations ${data.period} (${row.deals} opération${row.deals > 1 ? "s" : ""})`,
        amount: row.commissionHt,
        kind: "soumis",
      });
    if (row.ikAmount > 0)
      add.push({
        period: data.period,
        label: `Indemnités kilométriques ${data.period} (${row.km} km)`,
        amount: row.ikAmount,
        kind: "non_soumis",
      });
    const u = await svc
      .from("employees")
      .update({ details: { ...details, payroll: { ...payroll, adjustments: [...keep, ...add] } } })
      .eq("company_id", data.companyId)
      .eq("id", data.employeeId);
    if (u.error) throw new Error("Éléments non reportés.");
    return { added: add.length };
  });

export type TripIkRow = {
  negotiatorId: string;
  name: string;
  status: "salarie" | "independant" | "";
  ownVehicle: boolean;
  cv: number | null;
  kmYear: number;
  kmMonth: number;
  ikYear: number;
  ikMonth: number;
  linked: boolean;
};

/** Indemnités kilométriques par négociateur (barème fiscal, véhicule personnel), année en cours et mois en cours. */
export const getTripIk = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: z.string().uuid(), period: period.optional() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const c = context as unknown as Ctx;
    await requireOwner(c.supabase as SupabaseClient, c.userId, data.companyId);
    const svc = await admin();
    const month = data.period ?? new Date().toISOString().slice(0, 7),
      year = month.slice(0, 4),
      endMonth = nextMonth(month);
    const [neg, trips] = await Promise.all([
      svc.from("immo_negotiators").select("id,name,employee_id").eq("company_id", data.companyId),
      svc
        .from("immo_trips")
        .select("negotiator_id,trip_date,km")
        .eq("company_id", data.companyId)
        .gte("trip_date", `${year}-01-01`)
        .lt("trip_date", endMonth),
    ]);
    const negs = (neg.data ?? []) as { id: string; name: string; employee_id: string | null }[];
    const ids = negs.map((n) => n.employee_id).filter((x): x is string => Boolean(x));
    const emp = ids.length
      ? await svc
          .from("employees")
          .select("id,worker_status,own_vehicle,vehicle_cv,vehicle_electric")
          .eq("company_id", data.companyId)
          .in("id", ids)
      : { data: [] };
    const em = new Map(
      ((emp.data ?? []) as Record<string, unknown>[]).map((e) => [String(e["id"]), e]),
    );
    return negs.map<TripIkRow>((n) => {
      const e = n.employee_id ? em.get(n.employee_id) : undefined;
      const tr = (
        (trips.data ?? []) as { negotiator_id: string; trip_date: string; km: number | string }[]
      ).filter((t) => t.negotiator_id === n.id);
      const kmYear = tr.reduce((s, t) => s + Number(t.km), 0);
      const kmMonth = tr
        .filter((t) => t.trip_date.startsWith(month))
        .reduce((s, t) => s + Number(t.km), 0);
      const own = Boolean(e?.["own_vehicle"]),
        cv = e?.["vehicle_cv"] ? Number(e["vehicle_cv"]) : null,
        el = Boolean(e?.["vehicle_electric"]);
      const ikYear = own && cv ? bareme(kmYear, cv, el) : 0;
      const ikMonth = own && cv ? r2(ikYear - bareme(kmYear - kmMonth, cv, el)) : 0;
      return {
        negotiatorId: n.id,
        name: n.name,
        status: e ? (e["worker_status"] === "independant" ? "independant" : "salarie") : "",
        ownVehicle: own,
        cv,
        kmYear: r2(kmYear),
        kmMonth: r2(kmMonth),
        ikYear: r2(ikYear),
        ikMonth,
        linked: Boolean(e),
      };
    });
  });
