import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { aiReconciliation, applyReconciliation, autoReconcile, getReconciliation } from "@/lib/reconcile.functions";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { eur, fdate } from "@/lib/fmt";
import { Panel, Status } from "./ui";
import { BankClassifyPanel } from "./BankClassifyPanel";
import { BankConnectPanel } from "./BankConnectPanel";

type Row = Awaited<ReturnType<typeof getReconciliation>>["suggestions"][number];

/** Rapprochement bancaire : propositions (règles, puis assistant pour le reste) que l'utilisateur valide ; seuls les cas sûrs peuvent l'être d'un coup. */
export function ReconcilePanel({ company }: { company: Company }) {
  const qc = useQueryClient(), readFn = useServerFn(getReconciliation), applyFn = useServerFn(applyReconciliation), autoFn = useServerFn(autoReconcile), aiFn = useServerFn(aiReconciliation);
  const q = useQuery({ queryKey: ["reconcile", company.id], queryFn: () => readFn({ data: { companyId: company.id } }) });
  const [ai, setAi] = useState<Row[]>([]), [hidden, setHidden] = useState<Set<string>>(new Set()), [busy, setBusy] = useState(""), [msg, setMsg] = useState(""), [err, setErr] = useState("");
  // Automatique : l’assistant prépare ses propositions pour les mouvements que les règles n’expliquent pas, une fois par état du rapprochement (jamais validées sans clic).
  const leftover = (q.data?.toMatch ?? 0) - (q.data?.suggestions.length ?? 0);
  const auto = useQuery({ queryKey: ["reconcile-ai", company.id, q.data?.toMatch ?? 0, q.data?.matched ?? 0], enabled: !!q.data && leftover > 0, staleTime: Infinity, retry: false, queryFn: () => aiFn({ data: { companyId: company.id } }) });
  const autoRows = (auto.data?.suggestions ?? []) as Row[];
  const refresh = async () => { await qc.invalidateQueries({ predicate: (x) => x.queryKey.includes(company.id) }); };
  const d = q.data, rows = [...(d?.suggestions ?? []), ...(ai.length ? ai : autoRows)].filter((r) => !hidden.has(r.transactionId));
  const sure = rows.filter((r) => r.sure);
  const toItem = (r: Row) => ({ transactionId: r.transactionId, invoiceId: r.kind === "invoice" ? r.targetId : null, expenseId: r.kind === "expense" ? r.targetId : null, amount: r.amount });
  async function run(key: string, fn: () => Promise<string>) { setBusy(key); setErr(""); setMsg(""); try { setMsg(await fn()); await refresh(); } catch (e) { setErr(e instanceof Error ? e.message : "Opération impossible"); } finally { setBusy(""); } }
  const validate = (list: Row[], key: string) => run(key, async () => { const r = await applyFn({ data: { companyId: company.id, items: list.map(toItem) } }); setAi((a) => a.filter((x) => !list.some((l) => l.transactionId === x.transactionId))); return `${r.done} rapprochement${r.done > 1 ? "s" : ""} validé${r.done > 1 ? "s" : ""}${r.failed.length ? `, ${r.failed.length} refusé(s) : ${r.failed[0]}` : ""}.`; });
  const validateSure = () => run("sure", async () => { const r = await autoFn({ data: { companyId: company.id } }); return `${r.done} rapprochement${r.done > 1 ? "s" : ""} sûr${r.done > 1 ? "s" : ""} validé${r.done > 1 ? "s" : ""}${r.failed.length ? `, ${r.failed.length} refusé(s)` : ""}.`; });
  const askAi = () => run("ai", async () => { const r = await aiFn({ data: { companyId: company.id } }); setAi(r.suggestions); return r.suggestions.length ? `${r.suggestions.length} proposition(s) de l’assistant sur ${r.asked} mouvement(s) examiné(s) : à vérifier une par une.` : `L’assistant n’a trouvé aucune correspondance sûre sur ${r.asked} mouvement(s).`; });
  if (q.isPending) return <Panel title="Rapprochement bancaire"><p className="p-4 text-sm">Chargement…</p></Panel>;
  if (q.error || !d) return <Panel title="Rapprochement bancaire"><p role="alert" className="p-4 text-sm">Rapprochement indisponible.</p></Panel>;
  return (
    <>
    <BankConnectPanel companyId={company.id} />
    <Panel title="Rapprochement bancaire" subtitle={`${d.matched} mouvement(s) rapproché(s) sur ${d.total} · ${d.toMatch} à rapprocher · ${d.openInvoices} facture(s) à encaisser · ${d.openExpenses} dépense(s) à régler`} className="mb-6">
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <Button size="sm" disabled={!!busy || !sure.length} onClick={() => void validateSure()}>Valider les rapprochements sûrs ({sure.length})</Button>
        <Button size="sm" variant="outline" disabled={!!busy || d.toMatch === 0} onClick={() => void askAi()}>{busy === "ai" || auto.isFetching ? "Recherche…" : "Relancer l’assistant"}</Button>
        <span className="text-xs text-muted-foreground">{auto.isFetching ? "L’assistant cherche les correspondances restantes… " : ""}« Sûr » = montant identique et numéro de facture dans le libellé. Tout reste corrigeable dans le journal bancaire.</span>
      </div>
      {msg && <p role="status" className="p-3 text-sm text-primary">{msg}</p>}
      {err && <p role="alert" className="p-3 text-sm text-destructive">{err}</p>}
      {rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">{d.toMatch === 0 ? "Tous les mouvements sont rapprochés." : "Aucune proposition automatique. Utilisez « Chercher avec l’assistant » ou rapprochez à la main dans le journal bancaire ci-dessous."}</p> : (
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={`${r.transactionId}-${r.targetId}`} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{fdate(r.date)} · {r.label || "Mouvement"} <span className={r.txAmount < 0 ? "text-destructive" : ""}>{eur(r.txAmount)}</span></p>
                <p className="text-muted-foreground">→ {r.kind === "invoice" ? "Facture" : "Dépense"} {r.ref}{r.party && r.party !== r.ref ? ` · ${r.party}` : ""} ({eur(r.amount)})</p>
                <p className="text-xs text-muted-foreground">{r.reasons.join(" · ")}</p>
              </div>
              <div className="flex items-center gap-2">
                {r.sure ? <Status tone="success">Sûr</Status> : r.source === "ia" ? <Status tone="warning">Assistant</Status> : <Status tone="neutral">À vérifier</Status>}
                <Button size="sm" disabled={!!busy} onClick={() => void validate([r], r.transactionId)}>Valider</Button>
                <Button size="sm" variant="ghost" onClick={() => setHidden(new Set([...hidden, r.transactionId]))}>Ignorer</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
    <BankClassifyPanel company={company} />
    </>
  );
}
