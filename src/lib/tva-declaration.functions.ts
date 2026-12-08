import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin, requireOwner } from "./team.server";
import { effectiveMatches } from "./accounting";
import type { TvaInvoice, TvaPayment, TvaPurchase } from "./tva-declaration";

const input = z.object({ companyId: z.string().uuid(), year: z.number().int().min(2000).max(2100) });
type Ctx = { supabase: unknown; userId: string };
type DbRow = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0);

/** Données sources de la déclaration de TVA de l'année : factures, encaissements rapprochés, achats. Réservé au propriétaire. */
export const getTvaSources = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => input.parse(v))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    await requireOwner(ctx.supabase as SupabaseClient, ctx.userId, data.companyId);
    const svc = await admin(), id = data.companyId, from = `${data.year}-01-01`, to = `${data.year}-12-31`;
    const [co, mk, inv, cl, exp, op] = await Promise.all([
      svc.from("companies").select("name,siret,tva_regime,tax_regime,tva_periodicity,tva_due_day").eq("id", id).single(),
      svc.from("tva_asset_marks").select("src,source_id").eq("company_id", id).limit(10000),
      svc.from("invoices").select("id,number,issue_date,client_id,kind,status,total_ht,vat_amount,tax_mention,credit_for_invoice_id").eq("company_id", id).limit(5000),
      svc.from("clients").select("id,name").eq("company_id", id).limit(5000),
      svc.from("expenses").select("id,name,category,supplier,spent_on,amount_ht,tva_rate").eq("company_id", id).gte("spent_on", from).lte("spent_on", to).limit(5000),
      svc.from("operating_invoices").select("id,category,supplier,number,invoice_date,amount_ht,amount_ttc").eq("company_id", id).gte("invoice_date", from).lte("invoice_date", to).limit(5000),
    ]);
    for (const r of [co, mk, inv, cl, exp, op]) if (r.error) throw new Error("Sources de TVA indisponibles, réessayez.");
    const clients = new Map(((cl.data ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
    const invoices: TvaInvoice[] = ((inv.data ?? []) as DbRow[]).map((r) => ({ id: String(r["id"]), number: String(r["number"] ?? ""), issueDate: (r["issue_date"] as string | null) ?? null, client: clients.get(String(r["client_id"] ?? "")) ?? "Client divers", kind: String(r["kind"] ?? ""), status: String(r["status"] ?? ""), totalHt: num(r["total_ht"]), vat: num(r["vat_amount"]), taxMention: String(r["tax_mention"] ?? ""), creditFor: (r["credit_for_invoice_id"] as string | null) ?? null }));

    // Encaissements : rapprochements bancaires effectifs (corrections prises en compte) rattachés à une facture.
    const mt: DbRow[] = [];
    for (let from0 = 0; from0 < 20000; from0 += 1000) {
      const m = await svc.from("bank_matches").select("id,transaction_id,invoice_id,amount_ttc,corrects_id").eq("company_id", id).range(from0, from0 + 999);
      if (m.error) throw new Error("Rapprochements indisponibles.");
      mt.push(...((m.data ?? []) as DbRow[])); if ((m.data ?? []).length < 1000) break;
    }
    const eff = effectiveMatches(mt.map((m) => ({ id: String(m["id"]), corrects_id: (m["corrects_id"] as string | null) ?? null, t: String(m["transaction_id"]), inv: (m["invoice_id"] as string | null) ?? null, amt: num(m["amount_ttc"]) }))).filter((m) => m.inv);
    const txIds = [...new Set(eff.map((m) => m.t))], dates = new Map<string, string>();
    for (let i = 0; i < txIds.length; i += 200) {
      const t = await svc.from("bank_transactions").select("id,booked_on").eq("company_id", id).in("id", txIds.slice(i, i + 200));
      if (t.error) throw new Error("Opérations bancaires indisponibles.");
      for (const x of (t.data ?? []) as { id: string; booked_on: string }[]) dates.set(x.id, x.booked_on);
    }
    const payments: TvaPayment[] = eff.filter((m) => dates.has(m.t)).map((m) => ({ invoiceId: m.inv as string, bookedOn: dates.get(m.t) as string, amount: m.amt }));

    const marks = new Set(((mk.data ?? []) as { src: string; source_id: string }[]).map((m) => `${m.src}:${m.source_id}`));
    const purchases: TvaPurchase[] = [
      ...((exp.data ?? []) as DbRow[]).map((r): TvaPurchase => { const ht = num(r["amount_ht"]); return { id: String(r["id"]), src: "exp", label: String(r["name"] ?? ""), supplier: String(r["supplier"] ?? ""), date: String(r["spent_on"]), category: String(r["category"] ?? ""), ht, ttc: ht * (1 + num(r["tva_rate"]) / 100), isAsset: marks.has(`exp:${String(r["id"])}`) }; }),
      ...((op.data ?? []) as DbRow[]).map((r): TvaPurchase => ({ id: String(r["id"]), src: "op", label: `${String(r["category"] ?? "")} ${String(r["number"] ?? "")}`.trim(), supplier: String(r["supplier"] ?? ""), date: String(r["invoice_date"]), category: String(r["category"] ?? ""), ht: num(r["amount_ht"]), ttc: num(r["amount_ttc"]), isAsset: marks.has(`op:${String(r["id"])}`) })),
    ];
    const c = co.data as { name: string; siret: string; tva_regime: string | null; tax_regime: string | null; tva_periodicity: string | null; tva_due_day: number | null };
    return { company: { name: c.name, siret: c.siret, tvaRegime: c.tva_regime ?? "franchise", taxRegime: c.tax_regime ?? "", periodicity: c.tva_periodicity, dueDay: c.tva_due_day }, invoices, payments, purchases };
  });

const markInput = z.object({ companyId: z.string().uuid(), src: z.enum(["exp", "op"]), sourceId: z.string().uuid(), asset: z.boolean() });
/** Marque (ou démarque) un achat comme immobilisation : sa TVA passe en ligne 19 (CA3) / 23 (CA12). */
export const setAssetMark = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => markInput.parse(v))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    await requireOwner(ctx.supabase as SupabaseClient, ctx.userId, data.companyId);
    const svc = await admin();
    const r = data.asset
      ? await svc.from("tva_asset_marks").upsert({ company_id: data.companyId, src: data.src, source_id: data.sourceId })
      : await svc.from("tva_asset_marks").delete().eq("company_id", data.companyId).eq("src", data.src).eq("source_id", data.sourceId);
    if (r.error) throw new Error("Marquage impossible, réessayez.");
    return { ok: true };
  });

/** Jour limite de dépôt de la TVA (paramétrable par l'entreprise). */
export const setTvaDueDay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), dueDay: z.number().int().min(1).max(31).nullable() }).parse(v))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    await requireOwner(ctx.supabase as SupabaseClient, ctx.userId, data.companyId);
    const r = await (await admin()).from("companies").update({ tva_due_day: data.dueDay }).eq("id", data.companyId);
    if (r.error) throw new Error("Enregistrement impossible.");
    return { ok: true };
  });
