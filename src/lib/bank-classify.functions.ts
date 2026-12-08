import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin, requireOwner } from "./team.server";
import { loadReconciliation } from "./reconcile.functions";
import { EXPENSE_POSTS, INCOME_POSTS } from "./account-analysis";
import { postAllowed, suggestPost } from "./bank-categories";

const scope = z.object({ companyId: z.string().uuid() });
type DbRow = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0);
const round2 = (n: number) => Math.round(n * 100) / 100;
const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, (i + 1) * n));

async function owner(context: { supabase: unknown; userId: string }, companyId: string) {
  await requireOwner(context.supabase as SupabaseClient, context.userId, companyId);
  return (await admin()) as unknown as SupabaseClient;
}

/** Mouvements encore à traiter, avec une catégorie proposée : celle déjà choisie dans le livre (sûre), sinon une règle sur le libellé (à vérifier). */
export const getClassifyList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => scope.parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId), r = await loadReconciliation(svc, data.companyId);
    const todo = r.todo.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 400);
    // Catégorie déjà choisie dans le livre pour les mouvements venant d'un relevé importé.
    const ext = new Map<string, string>(), post = new Map<string, string>();
    for (const part of chunk(todo.map((t) => t.id), 150)) {
      const tx = await svc.from("bank_transactions").select("id,external_key").eq("company_id", data.companyId).in("id", part);
      for (const t of (tx.data ?? []) as DbRow[]) { const k = String(t["external_key"] ?? ""); if (k.startsWith("releve:")) ext.set(String(t["id"]), k.slice(7)); }
    }
    const keys = [...new Set(ext.values())], entryOf = new Map<string, string>();
    for (const part of chunk(keys, 150)) {
      const e = await svc.from("ledger_entries").select("id,source_key").eq("company_id", data.companyId).eq("entry_type", "ecriture").in("source_key", part);
      for (const x of (e.data ?? []) as DbRow[]) entryOf.set(String(x["source_key"]), String(x["id"]));
    }
    const entryIds = [...entryOf.values()], postOf = new Map<string, string>();
    for (const part of chunk(entryIds, 150)) {
      const p = await svc.from("ledger_entry_posts").select("entry_id,post").eq("company_id", data.companyId).in("entry_id", part);
      for (const x of (p.data ?? []) as DbRow[]) postOf.set(String(x["entry_id"]), String(x["post"]));
    }
    for (const t of todo) { const k = ext.get(t.id), e = k ? entryOf.get(k) : undefined, p = e ? postOf.get(e) : undefined; if (p && postAllowed(p, t.amount)) post.set(t.id, p); }
    const items = todo.map((t) => {
      const book = post.get(t.id), rule = book ? null : suggestPost(t.label, t.amount);
      return { id: t.id, date: t.date, label: t.label, amount: t.amount, suggested: book ?? rule ?? "", source: (book ? "livre" : rule ? "libelle" : "aucune") as "livre" | "libelle" | "aucune" };
    });
    // Derniers classements (corrigeables).
    const kl = await svc.from("bank_classifications").select("id,transaction_id,post,amount_ttc,corrects_id,created_at").eq("company_id", data.companyId).order("created_at", { ascending: false }).limit(300);
    const rows = (kl.data ?? []) as { id: string; transaction_id: string; post: string; amount_ttc: number; corrects_id: string | null; created_at: string }[];
    const corrected = new Set(rows.filter((k) => k.corrects_id).map((k) => k.corrects_id)), live = rows.filter((k) => !k.corrects_id && !corrected.has(k.id)).slice(0, 30);
    const labels = new Map<string, { label: string; date: string; amount: number }>();
    if (live.length) {
      const tx = await svc.from("bank_transactions").select("id,label,booked_on,amount_ttc").eq("company_id", data.companyId).in("id", live.map((k) => k.transaction_id));
      for (const t of (tx.data ?? []) as DbRow[]) labels.set(String(t["id"]), { label: String(t["label"] ?? ""), date: String(t["booked_on"]), amount: num(t["amount_ttc"]) });
    }
    const recent = live.map((k) => ({ id: k.id, post: k.post, amount: num(k.amount_ttc), label: labels.get(k.transaction_id)?.label ?? "", date: labels.get(k.transaction_id)?.date ?? k.created_at.slice(0, 10) }));
    return { total: r.todo.length, shown: items.length, items, recent, debitPosts: [...EXPENSE_POSTS] as string[], creditPosts: [...INCOME_POSTS] as string[] };
  });

const item = z.object({ transactionId: z.string().uuid(), post: z.string().min(2).max(120) });

/** Classe des mouvements sans pièce dans une catégorie. Le sens est vérifié ; la catégorie du livre est alignée pour les lignes de relevé. */
export const classifyMovements = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => scope.extend({ items: z.array(item).min(1).max(300) }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await owner(context, data.companyId), user = context.supabase as unknown as SupabaseClient;
    let done = 0; const failed: string[] = [];
    for (const it of data.items) {
      try {
        const tx = await svc.from("bank_transactions").select("id,amount_ttc,external_key").eq("company_id", data.companyId).eq("id", it.transactionId).maybeSingle();
        const row = tx.data as { id: string; amount_ttc: number; external_key: string | null } | null;
        if (!row) throw new Error("Mouvement introuvable");
        const amount = num(row.amount_ttc);
        if (!postAllowed(it.post, amount)) throw new Error(amount < 0 ? "Choisissez une catégorie de dépense pour un débit." : "Choisissez une catégorie d’encaissement pour un crédit.");
        const rest = await svc.rpc("bank_tx_rest", { _company: data.companyId, _transaction: it.transactionId });
        const left = round2(num(rest.data));
        if (rest.error || left <= 0.005) throw new Error("Mouvement déjà traité");
        const r = await user.rpc("classify_bank", { _company: data.companyId, _transaction: it.transactionId, _post: it.post, _amount: left, _key: crypto.randomUUID() });
        if (r.error) throw new Error(r.error.message);
        // Aligne la catégorie du livre (même mouvement, même catégorie) pour que la comptabilité suive.
        const k = row.external_key?.startsWith("releve:") ? row.external_key.slice(7) : "";
        if (k) {
          const e = await svc.from("ledger_entries").select("id,kind").eq("company_id", data.companyId).eq("entry_type", "ecriture").eq("source_key", k).maybeSingle();
          const le = e.data as { id: string; kind: string } | null;
          if (le && (le.kind === "recette") === (amount > 0)) await svc.from("ledger_entry_posts").upsert({ entry_id: le.id, company_id: data.companyId, post: it.post, set_by: context.userId, updated_at: new Date().toISOString() });
        }
        done++;
      } catch (e) { failed.push(e instanceof Error ? e.message : "Classement impossible"); }
    }
    return { done, failed };
  });

/** Corrige un classement (motif de 10 caractères minimum) : le mouvement redevient « à traiter », la trace reste. */
export const correctClassification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => scope.extend({ classificationId: z.string().uuid(), reason: z.string().trim().min(10, "Motif de 10 caractères minimum").max(500) }).parse(v))
  .handler(async ({ data, context }) => {
    await owner(context, data.companyId);
    const r = await (context.supabase as unknown as SupabaseClient).rpc("correct_bank_classification", { _company: data.companyId, _classification: data.classificationId, _reason: data.reason, _key: crypto.randomUUID() });
    if (r.error) throw new Error(r.error.message);
    return { ok: true };
  });
