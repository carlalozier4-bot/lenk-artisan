import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin, requireOwner } from "./team.server";
import { assetAccountFor, assetDotation, DEFAULT_DURATION, loanSchedule } from "./accounting-close";

type Ctx = { supabase: unknown; userId: string };
type DbRow = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0);
const uuid = z.string().uuid(), account = z.string().regex(/^\d{3,10}$/, "Compte : 3 à 10 chiffres.");
async function owner(context: Ctx, companyId: string) { await requireOwner(context.supabase as SupabaseClient, context.userId, companyId); return admin(); }
async function assertOpen(svc: SupabaseClient, companyId: string, year: number) {
  const r = await svc.from("acc_lines").select("id").eq("company_id", companyId).eq("fiscal_year", year).not("valid_date", "is", null).limit(1);
  if (r.error) throw new Error("Vérification impossible, réessayez.");
  if ((r.data ?? []).length) throw new Error(`L'exercice ${year} est validé : ses données de clôture sont figées.`);
}

/** Données de clôture saisies (ouverture, emprunts, stocks et régularisations, immobilisations) et leurs calculs. */
export const getClosingInputs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, year: z.number().int().min(2000).max(2100) }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context as unknown as Ctx, data.companyId), id = data.companyId;
    const [ob, ln, ci, am, mk] = await Promise.all([
      svc.from("acc_opening_balances").select("id,account,label,debit,credit").eq("company_id", id).eq("fiscal_year", data.year).order("account"),
      svc.from("acc_loans").select("id,label,lender,principal,annual_rate,start_date,months").eq("company_id", id).order("start_date"),
      svc.from("acc_closing_items").select("id,kind,label,account,amount_ht,vat").eq("company_id", id).eq("fiscal_year", data.year).order("created_at"),
      svc.from("acc_assets").select("id,label,acquired_on,cost_ht,duration_years,account,src,source_id").eq("company_id", id).order("acquired_on"),
      svc.from("tva_asset_marks").select("src,source_id").eq("company_id", id),
    ]);
    for (const r of [ob, ln, ci, am, mk]) if (r.error) throw new Error("Données de clôture indisponibles.");
    const marks = (mk.data ?? []) as { src: "exp" | "op"; source_id: string }[];
    const ids = (s: string) => marks.filter((m) => m.src === s).map((m) => m.source_id);
    const [e, o] = await Promise.all([
      ids("exp").length ? svc.from("expenses").select("id,name,category,supplier,spent_on,amount_ht").eq("company_id", id).in("id", ids("exp")) : Promise.resolve({ data: [] as DbRow[], error: null }),
      ids("op").length ? svc.from("operating_invoices").select("id,category,supplier,invoice_date,amount_ht").eq("company_id", id).in("id", ids("op")) : Promise.resolve({ data: [] as DbRow[], error: null }),
    ]);
    if (e.error || o.error) throw new Error("Immobilisations indisponibles.");
    const ov = new Map(((am.data ?? []) as DbRow[]).filter((a) => a["source_id"]).map((a) => [`${String(a["src"])}:${String(a["source_id"])}`, a]));
    const purchased = [
      ...((e.data ?? []) as DbRow[]).map((r) => ({ src: "exp" as const, r, date: String(r["spent_on"]), category: String(r["category"] ?? "") })),
      ...((o.data ?? []) as DbRow[]).map((r) => ({ src: "op" as const, r, date: String(r["invoice_date"]), category: String(r["category"] ?? "") })),
    ].map(({ src, r, date, category }) => {
      const x = ov.get(`${src}:${String(r["id"])}`), acc = x ? String(x["account"]) : assetAccountFor(category), years = x ? num(x["duration_years"]) : DEFAULT_DURATION[acc] ?? 5;
      const a = { id: String(r["id"]), label: `${String(r["supplier"] ?? "")} ${String(r["name"] ?? category)}`.trim(), acquiredOn: date, costHt: num(r["amount_ht"]), durationYears: years, account: acc };
      return { ...a, src, customized: Boolean(x), dotation: assetDotation(a, data.year) };
    });
    const manual = ((am.data ?? []) as DbRow[]).filter((a) => !a["source_id"]).map((a) => { const x = { id: String(a["id"]), label: String(a["label"]), acquiredOn: String(a["acquired_on"]), costHt: num(a["cost_ht"]), durationYears: num(a["duration_years"]), account: String(a["account"]) }; return { ...x, dotation: assetDotation(x, data.year) }; });
    const loans = ((ln.data ?? []) as DbRow[]).map((l) => {
      const x = { id: String(l["id"]), label: String(l["label"]), lender: String(l["lender"] ?? ""), principal: num(l["principal"]), annualRate: num(l["annual_rate"]), startDate: String(l["start_date"]), months: num(l["months"]) };
      const sched = loanSchedule(x), inYear = sched.filter((p) => p.date.startsWith(String(data.year)));
      return { ...x, payment: sched[0]?.payment ?? 0, interestYear: Math.round(inYear.reduce((s, p) => s + p.interest, 0) * 100) / 100, principalYear: Math.round(inYear.reduce((s, p) => s + p.principal, 0) * 100) / 100, remaining: (sched.filter((p) => p.date <= `${data.year}-12-31`).at(-1)?.balance ?? x.principal) };
    });
    return {
      opening: ((ob.data ?? []) as DbRow[]).map((r) => ({ id: String(r["id"]), account: String(r["account"]), label: String(r["label"] ?? ""), debit: num(r["debit"]), credit: num(r["credit"]) })),
      loans, purchased, manualAssets: manual,
      items: ((ci.data ?? []) as DbRow[]).map((r) => ({ id: String(r["id"]), kind: String(r["kind"]) as "stock" | "fnp" | "fae" | "cca" | "pca", label: String(r["label"]), account: String(r["account"]), amountHt: num(r["amount_ht"]), vat: num(r["vat"]) })),
    };
  });

const entry = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("opening"), companyId: uuid, year: z.number().int(), account, label: z.string().trim().max(120).default(""), debit: z.number().min(0).max(1e9), credit: z.number().min(0).max(1e9) }),
  z.object({ kind: z.literal("loan"), companyId: uuid, label: z.string().trim().min(2).max(120), lender: z.string().trim().max(120).default(""), principal: z.number().positive().max(1e9), annualRate: z.number().min(0).max(30), startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), months: z.number().int().min(1).max(480) }),
  z.object({ kind: z.literal("item"), companyId: uuid, year: z.number().int(), itemKind: z.enum(["stock", "fnp", "fae", "cca", "pca"]), label: z.string().trim().min(2).max(120), account, amountHt: z.number().min(0).max(1e9), vat: z.number().min(0).max(1e9).default(0) }),
  z.object({ kind: z.literal("asset"), companyId: uuid, label: z.string().trim().min(2).max(120), acquiredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), costHt: z.number().positive().max(1e9), durationYears: z.number().int().min(1).max(50), account, src: z.enum(["exp", "op"]).nullable().default(null), sourceId: uuid.nullable().default(null) }),
]);
/** Ajout ou réglage d'une donnée de clôture. Les écritures se recalculent seules à la prochaine ouverture de la comptabilité. */
export const saveClosingInput = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => entry.parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context as unknown as Ctx, data.companyId), c = data.companyId;
    let r;
    if (data.kind === "opening") { if (data.debit + data.credit <= 0) throw new Error("Saisissez un débit ou un crédit."); await assertOpen(svc, c, data.year); r = await svc.from("acc_opening_balances").insert({ company_id: c, fiscal_year: data.year, account: data.account, label: data.label, debit: data.debit, credit: data.credit }); }
    else if (data.kind === "loan") r = await svc.from("acc_loans").insert({ company_id: c, label: data.label, lender: data.lender, principal: data.principal, annual_rate: data.annualRate, start_date: data.startDate, months: data.months });
    else if (data.kind === "item") { await assertOpen(svc, c, data.year); r = await svc.from("acc_closing_items").insert({ company_id: c, fiscal_year: data.year, kind: data.itemKind, label: data.label, account: data.account, amount_ht: data.amountHt, vat: data.vat }); }
    else if (data.src && data.sourceId) r = await svc.from("acc_assets").upsert({ company_id: c, label: data.label, acquired_on: data.acquiredOn, cost_ht: data.costHt, duration_years: data.durationYears, account: data.account, src: data.src, source_id: data.sourceId }, { onConflict: "company_id,src,source_id" });
    else r = await svc.from("acc_assets").insert({ company_id: c, label: data.label, acquired_on: data.acquiredOn, cost_ht: data.costHt, duration_years: data.durationYears, account: data.account });
    if (r.error) throw new Error("Enregistrement impossible, vérifiez les valeurs.");
    return { ok: true };
  });

const TABLE = { opening: "acc_opening_balances", loan: "acc_loans", item: "acc_closing_items", asset: "acc_assets" } as const;
export const deleteClosingInput = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: uuid, kind: z.enum(["opening", "loan", "item", "asset"]), id: uuid, year: z.number().int().optional() }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context as unknown as Ctx, data.companyId);
    if ((data.kind === "opening" || data.kind === "item") && data.year) await assertOpen(svc, data.companyId, data.year);
    const r = await svc.from(TABLE[data.kind]).delete().eq("company_id", data.companyId).eq("id", data.id);
    if (r.error) throw new Error("Suppression impossible.");
    return { ok: true };
  });
