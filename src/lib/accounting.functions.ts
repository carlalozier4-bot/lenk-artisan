import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin, requireOwner } from "./team.server";
import { payslipEntries, type Payslip } from "./payroll";
import { assetAccountFor, assetEntries, carryForward, closingEntries, DEFAULT_DURATION, loanEntries, manualOpening, payrollEntries, vatSettlements, type Asset, type ClosingItem, type Loan, type OpeningRow, type PayrollInput } from "./accounting-close";
import { loadReconciliation } from "./reconcile.functions";
import { validationBlocked, bankEntry, checkFec, effectiveMatches, entrySignature, expenseEntry, invoiceEntry, isBalanced, isSociete, manualEntry, numberEntries, openingEntry, operatingEntry, reverseEntry, trialBalance, type AccCtx, type AccRow, type Entry } from "./accounting";

const input = z.object({ companyId: z.string().uuid(), year: z.number().int().min(2000).max(2100) });
type Ctx = { supabase: unknown; userId: string };
async function owner(context: Ctx, companyId: string) { await requireOwner(context.supabase as SupabaseClient, context.userId, companyId); return admin(); }
const num = (v: unknown) => Number(v ?? 0);
type DbRow = Record<string, unknown>;
const toRow = (r: DbRow): AccRow => ({ ecritureNum: num(r["ecriture_num"]), journalCode: String(r["journal_code"]), journalLib: String(r["journal_lib"]), ecritureDate: String(r["ecriture_date"]), compteNum: String(r["compte_num"]), compteLib: String(r["compte_lib"]), auxNum: (r["aux_num"] as string | null) ?? null, auxLib: (r["aux_lib"] as string | null) ?? null, pieceRef: String(r["piece_ref"] ?? ""), pieceDate: String(r["piece_date"]), ecritureLib: String(r["ecriture_lib"]), debit: num(r["debit"]), credit: num(r["credit"]), letKey: (r["let_key"] as string | null) ?? null, validDate: (r["valid_date"] as string | null) ?? null, source: String(r["source"]), lineNo: num(r["line_no"]), fiscalYear: num(r["fiscal_year"]) });

async function loadRows(svc: SupabaseClient, companyId: string, year: number): Promise<AccRow[]> {
  const out: AccRow[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const r = await svc.from("acc_lines").select("*").eq("company_id", companyId).eq("fiscal_year", year).order("ecriture_num").order("line_no").range(from, from + 999);
    if (r.error) throw new Error("Écritures indisponibles.");
    out.push(...((r.data ?? []) as DbRow[]).map(toRow));
    if ((r.data ?? []).length < 1000) break;
  }
  return out;
}
async function societe(svc: SupabaseClient, companyId: string) {
  const c = await svc.from("companies").select("name,siret,tax_regime,tva_regime,tva_rate,tva_periodicity").eq("id", companyId).single();
  if (c.error) throw new Error("Entreprise introuvable.");
  return c.data as Co;
}

/** Écritures de l'exercice, contrôles du FEC et balance. Réservé au propriétaire (société ou entreprise individuelle au réel). */
export const getAccounting = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => input.parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId), co = await societe(svc, data.companyId);
    const societeMode = isSociete(co);
    // Automatisme : les écritures suivent le livre de comptes, les factures, dépenses et relevés sans action manuelle.
    let auto: { changed: boolean; doublons: number; error: string | null } = { changed: false, doublons: 0, error: null };
    if (societeMode) { try { const r = await syncAccounting(svc, data.companyId, data.year, co); auto = { changed: r.changed, doublons: r.doublons, error: null }; } catch (e) { auto = { changed: false, doublons: 0, error: e instanceof Error ? e.message : "Synchronisation impossible." }; } }
    const rows = societeMode ? await loadRows(svc, data.companyId, data.year) : [];
    const validDate = rows.find((r) => r.validDate)?.validDate ?? null;
    const report = checkFec(rows, data.year);
    // Contrôle de cohérence avant validation : mouvements bancaires non rapprochés (charges ou produits comptés sans pièce), dépenses et factures sans mouvement bancaire.
    if (societeMode) {
      try {
        const rec = await loadReconciliation(svc, data.companyId);
        const todo = rec.todo.filter((t) => t.date.startsWith(String(data.year)));
        if (todo.length) report.warnings.push(`${todo.length} mouvement${todo.length > 1 ? "s" : ""} bancaire${todo.length > 1 ? "s" : ""} non rapproché${todo.length > 1 ? "s" : ""} (${todo.slice(0, 3).map((t) => `${t.date} ${t.label}`.slice(0, 40)).join(" ; ")}${todo.length > 3 ? "…" : ""}) : classé${todo.length > 1 ? "s" : ""} directement en charge ou produit, ils peuvent doubler une dépense ou une facture déjà saisie. Rapprochez-les dans le Livre de comptes.`);
        const exp = rec.open.filter((o) => o.kind === "expense" && o.date.startsWith(String(data.year))), inv = rec.open.filter((o) => o.kind === "invoice" && o.date.startsWith(String(data.year)));
        if (exp.length) report.warnings.push(`${exp.length} dépense${exp.length > 1 ? "s" : ""} sans mouvement bancaire : elle${exp.length > 1 ? "s restent" : " reste"} en dette fournisseur (401) tant qu’elle${exp.length > 1 ? "s ne sont" : " n’est"} pas rapprochée${exp.length > 1 ? "s" : ""}.`);
        if (inv.length) report.warnings.push(`${inv.length} facture${inv.length > 1 ? "s" : ""} client sans encaissement rapproché : elle${inv.length > 1 ? "s restent" : " reste"} en créance (411).`);
      } catch { /* le contrôle est informatif */ }
    }
    return { societe: societeMode, auto, name: co.name, siret: co.siret, rows, validDate, report, balance: trialBalance(rows) };
  });

type Co = { name: string; siret: string; tax_regime: string | null; tva_regime: string | null; tva_rate: number | null; tva_periodicity: string | null };
/** Toutes les écritures de l'exercice, calculées depuis les factures, dépenses, factures de fonctionnement, relevés rapprochés et saisies du livre de comptes. */
async function buildEntries(svc: SupabaseClient, companyId: string, year: number, co: Co): Promise<{ entries: Entry[]; doublons: number }> {
    const from = `${year}-01-01`, to = `${year}-12-31`, id = companyId;
    const [inv, exp, op, acc, tx, cl, an, ov, lg] = await Promise.all([
      svc.from("invoices").select("id,number,issue_date,client_id,kind,status,total_ht,vat_amount,credit_for_invoice_id").eq("company_id", id).gte("issue_date", from).lte("issue_date", to).limit(5000),
      svc.from("expenses").select("id,name,category,supplier,spent_on,amount_ht,tva_rate").eq("company_id", id).gte("spent_on", from).lte("spent_on", to).limit(5000),
      svc.from("operating_invoices").select("id,category,supplier,number,invoice_date,amount_ht,amount_ttc").eq("company_id", id).gte("invoice_date", from).lte("invoice_date", to).limit(5000),
      svc.from("bank_accounts").select("id,opening_date,opening_balance").eq("company_id", id),
      svc.from("bank_transactions").select("id,booked_on,label,amount_ttc,external_key").eq("company_id", id).gte("booked_on", from).lte("booked_on", to).limit(20000),
      svc.from("clients").select("id,name").eq("company_id", id).limit(5000),
      svc.from("statement_analyses").select("line_categories").eq("company_id", id),
      svc.from("ledger_entry_posts").select("entry_id,post").eq("company_id", id).limit(50000),
      svc.from("ledger_entries").select("id,kind,entry_type,booked_on,label,counterparty,amount_ttc,payment_mode,reference,correction_of").eq("company_id", id).eq("source", "manuel").gte("booked_on", from).lte("booked_on", to).limit(20000),
    ]);
    for (const r of [inv, exp, op, acc, tx, cl, an, ov, lg]) if (r.error) throw new Error("Sources comptables indisponibles, réessayez.");
    // Données d'inventaire et de clôture : immobilisations, emprunts, paie, stocks, charges à payer, ouverture.
    const [mk, am, ln, ci, ts, em, pv, ob] = await Promise.all([
      svc.from("tva_asset_marks").select("src,source_id").eq("company_id", id).limit(5000),
      svc.from("acc_assets").select("id,label,acquired_on,cost_ht,duration_years,account,src,source_id").eq("company_id", id).limit(2000),
      svc.from("acc_loans").select("id,label,principal,annual_rate,start_date,months").eq("company_id", id).limit(200),
      svc.from("acc_closing_items").select("id,fiscal_year,kind,label,account,amount_ht,vat").eq("company_id", id).in("fiscal_year", [year, year - 1]).limit(2000),
      svc.from("timesheets").select("employee_id,entry_date,hours,days,cost_pay_mode,cost_pay_rate,cost_employer_rate").eq("company_id", id).gte("entry_date", from).lte("entry_date", to).limit(20000),
      svc.from("employees").select("id,pay_mode,pay_rate,employer_rate").eq("company_id", id).limit(2000),
      svc.from("acc_lines").select("compte_num,aux_num,aux_lib,debit,credit,ecriture_date").eq("company_id", id).eq("fiscal_year", year - 1).limit(50000),
      svc.from("acc_opening_balances").select("id,account,label,debit,credit").eq("company_id", id).eq("fiscal_year", year).limit(500),
    ]);
    for (const r of [mk, am, ln, ci, ts, em, pv, ob]) if (r.error) throw new Error("Données de clôture indisponibles, réessayez.");
    const txs = (tx.data ?? []) as DbRow[], txIds = txs.map((t) => String(t["id"]));
    const matches: DbRow[] = [];
    for (let i = 0; i < txIds.length; i += 200) { const m = await svc.from("bank_matches").select("id,transaction_id,invoice_id,expense_id,amount_ttc,corrects_id").eq("company_id", id).in("transaction_id", txIds.slice(i, i + 200)); if (m.error) throw new Error("Rapprochements indisponibles."); matches.push(...((m.data ?? []) as DbRow[])); }
    const eff = effectiveMatches(matches.map((m) => ({ id: String(m["id"]), corrects_id: (m["corrects_id"] as string | null) ?? null, t: String(m["transaction_id"]), inv: (m["invoice_id"] as string | null) ?? null, exp: (m["expense_id"] as string | null) ?? null, amt: num(m["amount_ttc"]) })));
    // Poste (analyse IA) de chaque ligne de relevé : external_key « releve:<source_key> » → écriture du livre → analyse.
    const keys = txs.map((t) => String(t["external_key"])).filter((k) => k.startsWith("releve:")).map((k) => k.slice(7));
    const ledgerIdByKey = new Map<string, string>();
    for (let i = 0; i < keys.length; i += 200) { const l = await svc.from("ledger_entries").select("id,source_key").eq("company_id", id).in("source_key", keys.slice(i, i + 200)); if (l.error) throw new Error("Livre indisponible."); for (const x of (l.data ?? []) as { id: string; source_key: string }[]) ledgerIdByKey.set(x.source_key, x.id); }
    const postByLedger = new Map<string, string>();
    for (const a of (an.data ?? []) as { line_categories: Record<string, string> | null }[]) for (const [k, v] of Object.entries(a.line_categories ?? {})) postByLedger.set(k, v);
    // Catégorie choisie à la main : elle l'emporte sur le classement de l'IA.
    for (const o of (ov.data ?? []) as { entry_id: string; post: string }[]) postByLedger.set(o.entry_id, o.post);

    const clients = new Map(((cl.data ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
    const invoiceInfo = new Map<string, { client: string; vat?: number; ttc?: number }>(), expenseInfo = new Map<string, { supplier: string }>();
    const reel = co.tva_regime === "reel";
    const empById = new Map(((em.data ?? []) as DbRow[]).map((e) => [String(e["id"]), e]));
    const payInputs: PayrollInput[] = ((ts.data ?? []) as DbRow[]).map((t) => {
      const e = empById.get(String(t["employee_id"] ?? "")), mode = String(t["cost_pay_mode"] ?? e?.["pay_mode"] ?? "hourly");
      return { employeeId: String(t["employee_id"] ?? ""), date: String(t["entry_date"] ?? ""), units: mode === "daily" ? num(t["days"]) : num(t["hours"]), wageRate: num(t["cost_pay_rate"] ?? e?.["pay_rate"]), costRate: num(t["cost_employer_rate"] ?? e?.["employer_rate"]) };
    }).filter((p) => p.date && p.units > 0);
    // Bulletins validés : ils font foi pour leur mois ; les mois sans bulletin validé restent estimés depuis le pointage.
    const psq = await svc.from("payslips").select("period,snapshot").eq("company_id", id).eq("status", "validated").gte("period", `${year}-01`).lte("period", `${year}-12`);
    if (psq.error) throw new Error("Bulletins de paie indisponibles, réessayez.");
    const slipEntries = payslipEntries(((psq.data ?? []) as { snapshot: Payslip }[]).map((r) => r.snapshot), year), slipMonths = new Set(((psq.data ?? []) as { period: string }[]).map((r) => r.period));
    const payroll = [...slipEntries, ...payrollEntries(payInputs.filter((p) => !slipMonths.has(p.date.slice(0, 7))), year)];
    const entries: Entry[] = [], ctx: AccCtx = { kind: co.tax_regime === "ei_reel" ? "ei" : "societe", reel, onReceipts: reel, payroll: payroll.length > 0 };
    // Immobilisations : achats marqués (toutes années jusqu'à l'exercice) + lignes saisies. Une ligne liée à un achat en fixe la durée et le compte.
    const marked = new Map<string, true>(); for (const m of (mk.data ?? []) as { src: string; source_id: string }[]) marked.set(`${m.src}:${m.source_id}`, true);
    const overrides = new Map<string, DbRow>(); for (const a of (am.data ?? []) as DbRow[]) if (a["source_id"]) overrides.set(`${String(a["src"])}:${String(a["source_id"])}`, a);
    const markedExp = [...marked.keys()].filter((k) => k.startsWith("exp:")).map((k) => k.slice(4)), markedOp = [...marked.keys()].filter((k) => k.startsWith("op:")).map((k) => k.slice(3));
    const [mExp, mOp] = await Promise.all([
      markedExp.length ? svc.from("expenses").select("id,name,category,supplier,spent_on,amount_ht").eq("company_id", id).in("id", markedExp.slice(0, 500)) : Promise.resolve({ data: [], error: null }),
      markedOp.length ? svc.from("operating_invoices").select("id,category,supplier,invoice_date,amount_ht").eq("company_id", id).in("id", markedOp.slice(0, 500)) : Promise.resolve({ data: [], error: null }),
    ]);
    if (mExp.error || mOp.error) throw new Error("Immobilisations indisponibles, réessayez.");
    const assets: Asset[] = [];
    const addAsset = (src: "exp" | "op", r: DbRow, date: string, category: string) => {
      const ov = overrides.get(`${src}:${String(r["id"])}`), account = ov ? String(ov["account"]) : assetAccountFor(category);
      assets.push({ id: `${src}-${String(r["id"])}`, label: `${String(r["supplier"] ?? "")} ${String(r["name"] ?? category)}`.trim(), acquiredOn: date, costHt: num(r["amount_ht"]), durationYears: ov ? num(ov["duration_years"]) : DEFAULT_DURATION[account] ?? 5, account });
    };
    for (const r of (mExp.data ?? []) as DbRow[]) addAsset("exp", r, String(r["spent_on"]), String(r["category"] ?? ""));
    for (const r of (mOp.data ?? []) as DbRow[]) addAsset("op", r, String(r["invoice_date"]), String(r["category"] ?? ""));
    for (const a of (am.data ?? []) as DbRow[]) if (!a["source_id"]) assets.push({ id: String(a["id"]), label: String(a["label"]), acquiredOn: String(a["acquired_on"]), costHt: num(a["cost_ht"]), durationYears: num(a["duration_years"]), account: String(a["account"]) });
    const assetAccount = (src: "exp" | "op", rid: string) => assets.find((a) => a.id === `${src}-${rid}`)?.account;
    for (const r of (inv.data ?? []) as DbRow[]) {
      if (String(r["status"]) === "Brouillon") continue;
      const client = clients.get(String(r["client_id"] ?? "")) ?? "Client divers"; invoiceInfo.set(String(r["id"]), { client, vat: Math.abs(num(r["vat_amount"])), ttc: Math.abs(num(r["total_ht"])) + Math.abs(num(r["vat_amount"])) });
      entries.push(invoiceEntry({ id: String(r["id"]), number: String(r["number"] ?? ""), issueDate: String(r["issue_date"]), client, kind: String(r["kind"] ?? ""), totalHt: num(r["total_ht"]), vat: num(r["vat_amount"]), creditFor: (r["credit_for_invoice_id"] as string | null) ?? null }, ctx.onReceipts ? "44574" : "44571"));
    }
    for (const r of (exp.data ?? []) as DbRow[]) { expenseInfo.set(String(r["id"]), { supplier: String(r["supplier"] ?? "") }); entries.push(expenseEntry({ id: String(r["id"]), name: String(r["name"] ?? ""), category: String(r["category"] ?? ""), supplier: String(r["supplier"] ?? ""), spentOn: String(r["spent_on"]), amountHt: num(r["amount_ht"]), tvaRate: num(r["tva_rate"]) }, { ...(marked.has(`exp:${String(r["id"])}`) ? { asset: { account: assetAccount("exp", String(r["id"])) ?? assetAccountFor(String(r["category"] ?? "")) } } : {}), ...(reel && String(r["category"] ?? "") === "Sous-traitance" ? { autoliqRate: 20 } : {}) })); }
    for (const r of (op.data ?? []) as DbRow[]) entries.push(operatingEntry({ id: String(r["id"]), category: String(r["category"] ?? ""), supplier: String(r["supplier"] ?? ""), number: String(r["number"] ?? ""), date: String(r["invoice_date"]), ht: num(r["amount_ht"]), ttc: num(r["amount_ttc"]) }, marked.has(`op:${String(r["id"])}`) ? { asset: { account: assetAccount("op", String(r["id"])) ?? assetAccountFor(String(r["category"] ?? "")) } } : {}));
    // Emprunts : échéancier → déblocage, capital 164 et intérêts 661. Les lignes de relevé qui correspondent (±5 jours, ±1 €) ne sont pas comptées deux fois.
    const loanList: Loan[] = ((ln.data ?? []) as DbRow[]).map((l) => ({ id: String(l["id"]), label: String(l["label"]), principal: num(l["principal"]), annualRate: num(l["annual_rate"]), startDate: String(l["start_date"]), months: num(l["months"]) }));
    const loanSkip = new Set<string>(), loanEntryList: Entry[] = [], daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
    for (const l of loanList) {
      const r = loanEntries(l, year); loanEntryList.push(...r.entries);
      for (const tg of r.matchTargets) { const hit = txs.find((t) => !loanSkip.has(String(t["id"])) && daysApart(String(t["booked_on"]), tg.date) <= 5 && Math.abs(num(t["amount_ttc"]) - tg.amount) <= 1); if (hit) loanSkip.add(String(hit["id"])); }
    }
    const bankEntryByLedger = new Map<string, Entry>();
    for (const t of txs) {
      const key = String(t["external_key"]).startsWith("releve:") ? String(t["external_key"]).slice(7) : "", ledgerId = key ? ledgerIdByKey.get(key) : undefined;
      if (num(t["amount_ttc"]) === 0 || loanSkip.has(String(t["id"]))) continue;
      const be = bankEntry({ id: String(t["id"]), bookedOn: String(t["booked_on"]), label: String(t["label"]), amount: num(t["amount_ttc"]), post: ledgerId ? postByLedger.get(ledgerId) ?? null : null, matches: eff.filter((m) => m.t === String(t["id"])).map((m) => ({ invoiceId: m.inv, expenseId: m.exp, amount: m.amt })) }, invoiceInfo, expenseInfo, ctx);
      entries.push(be); if (ledgerId) bankEntryByLedger.set(ledgerId, be);
    }
    // Ouverture : report à nouveau de l'exercice précédent s'il existe, sinon bilan d'ouverture saisi. L'ouverture bancaire simple n'est utilisée que sans à-nouveaux sur la banque.
    const prevRows = ((pv.data ?? []) as DbRow[]).map((r) => ({ compteNum: String(r["compte_num"]), auxNum: (r["aux_num"] as string | null) ?? null, auxLib: (r["aux_lib"] as string | null) ?? null, debit: num(r["debit"]), credit: num(r["credit"]), ecritureDate: String(r["ecriture_date"]) }));
    const anEntry = prevRows.length ? carryForward(prevRows, year) : manualOpening(((ob.data ?? []) as DbRow[]).map((r): OpeningRow => ({ id: String(r["id"]), account: String(r["account"]), label: String(r["label"] ?? ""), debit: num(r["debit"]), credit: num(r["credit"]) })), year);
    if (anEntry) entries.push(anEntry);
    const anHasBank = Boolean(anEntry?.lines.some((l) => l.account === "512000"));
    const anBalance = (prefixes: string[]) => (anEntry?.lines ?? []).filter((l) => prefixes.some((p) => l.account.startsWith(p))).reduce((acc2, l) => { acc2[l.account] = (acc2[l.account] ?? 0) + l.debit - l.credit; return acc2; }, {} as Record<string, number>);
    if (!anHasBank) for (const a of (acc.data ?? []) as DbRow[]) { const d = String(a["opening_date"]); if (d.startsWith(String(year)) && num(a["opening_balance"]) !== 0) entries.push(openingEntry({ accountId: String(a["id"]), date: d, amount: num(a["opening_balance"]) })); }
    // Saisies manuelles du livre de comptes (espèces, chèques…). Une saisie non espèces déjà visible sur un relevé (même montant, ±5 jours) n'est pas comptée deux fois.
    const vatRate = co.tva_regime === "reel" ? num(co.tva_rate) : 0;
    const skippedIds = new Set<string>(); let doublons = 0;
    const lgRows = ((lg.data ?? []) as DbRow[]).filter((m) => String(m["entry_type"]) === "ecriture");
    const near = (d1: string, d2: string) => Math.abs(Date.parse(d1) - Date.parse(d2)) <= 5 * 86_400_000;
    for (const m of lgRows) {
      if (String(m["payment_mode"]) === "especes") continue;
      const amt = num(m["amount_ttc"]) * (String(m["kind"]) === "recette" ? 1 : -1);
      if (txs.some((t) => Math.abs(num(t["amount_ttc"]) - amt) < 0.005 && near(String(t["booked_on"]), String(m["booked_on"])))) { skippedIds.add(String(m["id"])); doublons++; }
    }
    for (const m of (lg.data ?? []) as DbRow[]) {
      const reversal = String(m["entry_type"]) === "annulation", origin = String(m["correction_of"] ?? "");
      if (skippedIds.has(String(m["id"])) || (reversal && skippedIds.has(origin))) continue;
      const mirrored = reversal && origin ? bankEntryByLedger.get(origin) : undefined;
      // Une ligne de relevé annulée dans le livre : on inverse exactement son écriture bancaire (mêmes comptes), pas une écriture reconstruite.
      if (mirrored) { entries.push(reverseEntry(mirrored, { id: String(m["id"]), date: String(m["booked_on"]), label: String(m["label"] ?? "").replace(/^Annulation de l'écriture n° \d+ : /, ""), reason: String(m["reason"] ?? "") })); continue; }
      entries.push(manualEntry({ id: String(m["id"]), kind: String(m["kind"]) === "recette" ? "recette" : "achat", reversal, date: String(m["booked_on"]), label: String(m["label"] ?? ""), counterparty: String(m["counterparty"] ?? ""), amountTtc: num(m["amount_ttc"]), mode: String(m["payment_mode"] ?? ""), reference: String(m["reference"] ?? ""), vatRate, post: postByLedger.get(reversal && origin ? origin : String(m["id"])) ?? null }));
    }
    // Écritures d'inventaire et de clôture : emprunts, amortissements, paie, stocks, charges à payer / constatées d'avance (avec extourne), TVA.
    entries.push(...loanEntryList, ...assetEntries(assets, year), ...payroll);
    const toItem = (r: DbRow): ClosingItem => ({ id: String(r["id"]), kind: String(r["kind"]) as ClosingItem["kind"], label: String(r["label"]), account: String(r["account"]), amountHt: num(r["amount_ht"]), vat: num(r["vat"]) });
    const cis = (ci.data ?? []) as DbRow[], items = cis.filter((r) => num(r["fiscal_year"]) === year).map(toItem), prevItems = cis.filter((r) => num(r["fiscal_year"]) === year - 1).map(toItem);
    const initialStock = Object.fromEntries(Object.entries(anBalance(["31", "32", "37"])).filter(([, v]) => v > 0));
    entries.push(...closingEntries(items, prevItems, year, initialStock));
    if (reel && (co.tva_periodicity === "mensuelle" || co.tva_periodicity === "trimestrielle" || co.tva_periodicity === "annuelle_simplifiee")) {
      const credit = Object.values(anBalance(["44567"])).reduce((a, b) => a + b, 0);
      entries.push(...vatSettlements(entries, co.tva_periodicity, year, Math.max(0, credit)));
    }
    const bad = entries.filter((e) => !isBalanced(e));
    if (bad.length) throw new Error(`${bad.length} écriture(s) déséquilibrée(s) (${bad[0]!.label}) : génération annulée.`);
    return { entries, doublons };
}

/** Synchronise les écritures non validées avec les sources. N'écrit en base que si le contenu a changé (ou si `force`). */
async function syncAccounting(svc: SupabaseClient, companyId: string, year: number, co: Co, force = false) {
  const existing = await loadRows(svc, companyId, year);
  if (existing.some((r) => r.validDate)) return { locked: true, changed: false, entries: new Set(existing.map((r) => r.ecritureNum)).size, lines: existing.length, doublons: 0 };
  const { entries, doublons } = await buildEntries(svc, companyId, year, co);
  const rows = numberEntries(entries, year), changed = force || entrySignature(rows) !== entrySignature(existing);
  if (changed) {
    const del = await svc.from("acc_lines").delete().eq("company_id", companyId).eq("fiscal_year", year).is("valid_date", null);
    if (del.error) throw new Error("Régénération impossible.");
    for (let i = 0; i < rows.length; i += 500) {
      const ins = await svc.from("acc_lines").insert(rows.slice(i, i + 500).map((r) => ({ company_id: companyId, fiscal_year: r.fiscalYear, ecriture_num: r.ecritureNum, journal_code: r.journalCode, journal_lib: r.journalLib, ecriture_date: r.ecritureDate, compte_num: r.compteNum, compte_lib: r.compteLib, aux_num: r.auxNum, aux_lib: r.auxLib, piece_ref: r.pieceRef, piece_date: r.pieceDate, ecriture_lib: r.ecritureLib, debit: r.debit, credit: r.credit, let_key: r.letKey, source: r.source, line_no: r.lineNo })));
      if (ins.error) throw new Error(`Écritures non enregistrées : ${ins.error.message}`);
    }
  }
  return { locked: false, changed, entries: new Set(rows.map((r) => r.ecritureNum)).size, lines: rows.length, doublons };
}

/** Régénération forcée (bouton « Recalculer »). */
export const generateAccounting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => input.parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId), co = await societe(svc, data.companyId);
    if (!isSociete(co)) throw new Error("La comptabilité en partie double est réservée aux sociétés et entreprises individuelles au réel (Paramètres › Statut).");
    const r = await syncAccounting(svc, data.companyId, data.year, co, true);
    if (r.locked) throw new Error(`L'exercice ${data.year} est validé : il ne peut plus recevoir d'écritures.`);
    return { entries: r.entries, lines: r.lines, doublons: r.doublons };
  });

/** Validation de l'exercice : les écritures sont figées (date de validation), condition pour exporter le FEC. */
export const validateAccounting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => input.parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId), co = await societe(svc, data.companyId);
    if (!isSociete(co)) throw new Error("Réservé aux sociétés et entreprises individuelles au réel.");
    const early = validationBlocked(data.year, new Date().toISOString().slice(0, 10)); if (early) throw new Error(early);
    const rows = await loadRows(svc, data.companyId, data.year);
    const blocking = checkFec(rows, data.year).errors.filter((e) => !e.startsWith("Exercice non validé"));
    if (blocking.length) throw new Error(blocking[0]!);
    if (rows.some((r) => r.validDate)) throw new Error("Exercice déjà validé.");
    const today = new Date().toISOString().slice(0, 10);
    const up = await svc.from("acc_lines").update({ valid_date: today }).eq("company_id", data.companyId).eq("fiscal_year", data.year).is("valid_date", null);
    if (up.error) throw new Error("Validation impossible, réessayez.");
    return { validDate: today, lines: rows.length };
  });
