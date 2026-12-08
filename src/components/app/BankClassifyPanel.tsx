import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { eur, fdate } from "@/lib/fmt";
import { classifyMovements, correctClassification, getClassifyList } from "@/lib/bank-classify.functions";
import { DataTable, Panel, Status } from "./ui";

type Item = Awaited<ReturnType<typeof getClassifyList>>["items"][number];

/**
 * Classer sans pièce : frais bancaires, impôts, cotisations, loyers… n'ont pas de facture dans l'application. Le mouvement est traité par une catégorie
 * (proposée d'après le livre ou le libellé, jamais validée sans clic) et sort de la liste « à rapprocher ». Corrigeable avec un motif.
 */
export function BankClassifyPanel({ company }: { company: Company }) {
  const qc = useQueryClient(), listFn = useServerFn(getClassifyList), classifyFn = useServerFn(classifyMovements), correctFn = useServerFn(correctClassification);
  const q = useQuery({ queryKey: ["bank-classify", company.id], queryFn: () => listFn({ data: { companyId: company.id } }) });
  const [chosen, setChosen] = useState<Record<string, string>>({}), [picked, setPicked] = useState<Set<string>>(new Set()), [sens, setSens] = useState<"all" | "debit" | "credit">("all"), [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(""), [err, setErr] = useState(""), [fixing, setFixing] = useState(""), [reason, setReason] = useState("");
  const d = q.data;
  const postOf = (i: Item) => chosen[i.id] ?? i.suggested;
  const view = useMemo(() => (d?.items ?? []).filter((i) => (sens === "all" || (sens === "debit") === (i.amount < 0)) && (!search.trim() || `${i.label} ${postOf(i)}`.toLocaleLowerCase("fr").includes(search.trim().toLocaleLowerCase("fr")))), [d, sens, search, chosen]); // eslint-disable-line react-hooks/exhaustive-deps
  const book = (d?.items ?? []).filter((i) => i.source === "livre");
  const refresh = () => qc.invalidateQueries({ predicate: (x) => x.queryKey.includes(company.id) });
  async function run(list: Item[], label: string) {
    const items = list.filter((i) => postOf(i)).map((i) => ({ transactionId: i.id, post: postOf(i) }));
    if (!items.length) { setErr("Choisissez une catégorie pour les lignes sélectionnées."); return; }
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await classifyFn({ data: { companyId: company.id, items } });
      setPicked(new Set()); setChosen({});
      setMsg(`${r.done} mouvement${r.done > 1 ? "s" : ""} classé${r.done > 1 ? "s" : ""} (${label})${r.failed.length ? ` · ${r.failed.length} refusé(s) : ${[...new Set(r.failed)].join(" ; ")}` : ""}.`);
      await refresh();
    } catch (e) { setErr(e instanceof Error ? e.message : "Classement impossible"); } finally { setBusy(false); }
  }
  async function fix(id: string) {
    setBusy(true); setErr(""); setMsg("");
    try { await correctFn({ data: { companyId: company.id, classificationId: id, reason } }); setFixing(""); setReason(""); setMsg("Classement corrigé : le mouvement est de nouveau à traiter."); await refresh(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Correction impossible"); } finally { setBusy(false); }
  }
  if (q.isPending) return <Panel title="Classer sans pièce"><p className="p-4 text-sm">Chargement…</p></Panel>;
  if (q.error || !d) return <Panel title="Classer sans pièce"><p role="alert" className="p-4 text-sm">Classement indisponible.</p></Panel>;
  const sel = view.filter((i) => picked.has(i.id));
  const allPicked = view.length > 0 && view.every((i) => picked.has(i.id));
  return (
    <Panel title="Classer sans pièce" subtitle={`${d.total} mouvement(s) sans facture ni dépense associée : frais bancaires, impôts, cotisations, loyers, emprunts…`} className="mb-6">
      <div className="space-y-3 border-b p-3">
        <p className="text-xs text-muted-foreground">Pour un mouvement qui n’a pas de facture (frais bancaires, impôt, cotisation…), choisissez sa catégorie : il est alors traité et sort de la liste à rapprocher. La catégorie est aussi reportée dans votre livre. « Proposé d’après le livre » = catégorie que vous aviez déjà choisie ; « d’après le libellé » = piste à vérifier. Rien n’est classé sans votre clic.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={busy || !book.length} onClick={() => void run(book, "catégorie du livre")}>Classer d’après le livre ({book.length})</Button>
          <Button size="sm" variant="outline" disabled={busy || !sel.length} onClick={() => void run(sel, "sélection")}>Classer la sélection ({sel.length})</Button>
          <select aria-label="Sens des mouvements" className="native-select w-auto" value={sens} onChange={(e) => setSens(e.target.value as typeof sens)}><option value="all">Tous</option><option value="debit">Débits (paiements)</option><option value="credit">Crédits (encaissements)</option></select>
          <Input aria-label="Rechercher un mouvement" placeholder="Rechercher (libellé, catégorie)…" className="h-9 w-56" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {d.shown < d.total && <p className="text-xs text-warning">{d.shown} mouvements affichés sur {d.total} (les plus récents) : classez-les, les suivants apparaîtront.</p>}
      </div>
      {msg && <p role="status" className="p-3 text-sm text-primary">{msg}</p>}
      {err && <p role="alert" className="p-3 text-sm text-destructive">{err}</p>}
      {d.total === 0 ? <p className="p-4 text-sm text-muted-foreground">Aucun mouvement à classer.</p> : (
        <DataTable rows={view} cols={[
          { key: "x", label: (<input type="checkbox" aria-label="Tout sélectionner" checked={allPicked} onChange={(e) => setPicked(e.target.checked ? new Set(view.map((i) => i.id)) : new Set())} />) as never, render: (i) => <input type="checkbox" aria-label={`Sélectionner ${i.label}`} checked={picked.has(i.id)} onChange={(e) => { const n = new Set(picked); if (e.target.checked) n.add(i.id); else n.delete(i.id); setPicked(n); }} /> },
          { key: "d", label: "Date", render: (i) => fdate(i.date) },
          { key: "l", label: "Libellé", render: (i) => <span className="break-words">{i.label || "Mouvement"}</span> },
          { key: "a", label: "Montant", render: (i) => <span className={i.amount < 0 ? "text-destructive" : ""}>{eur(i.amount)}</span> },
          { key: "c", label: "Catégorie", render: (i) => (
            <span className="flex flex-col gap-1">
              <select aria-label={`Catégorie de ${i.label}`} className="native-select max-w-[16rem] text-xs" value={postOf(i)} onChange={(e) => { setChosen({ ...chosen, [i.id]: e.target.value }); if (e.target.value) setPicked(new Set(picked).add(i.id)); }}>
                <option value="">Choisir…</option>{(i.amount < 0 ? d.debitPosts : d.creditPosts).map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
              {i.source === "livre" && !chosen[i.id] && <Status tone="success">Proposé d’après le livre</Status>}
              {i.source === "libelle" && !chosen[i.id] && <Status tone="warning">D’après le libellé</Status>}
            </span>) },
        ]} />
      )}
      {d.recent.length > 0 && (
        <details className="border-t p-3 text-sm"><summary className="cursor-pointer font-medium">Classements enregistrés ({d.recent.length} derniers)</summary>
          <ul className="mt-2 divide-y">
            {d.recent.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0 flex-1 break-words">{fdate(k.date)} · {k.label || "Mouvement"} · {eur(k.amount)} → <strong>{k.post}</strong></span>
                {fixing === k.id ? (
                  <span className="flex flex-wrap items-center gap-2"><Input aria-label="Motif de la correction" placeholder="Motif (10 caractères min.)" className="h-8 w-56" value={reason} onChange={(e) => setReason(e.target.value)} /><Button size="sm" disabled={busy || reason.trim().length < 10} onClick={() => void fix(k.id)}>Corriger</Button><Button size="sm" variant="ghost" onClick={() => { setFixing(""); setReason(""); }}>Annuler</Button></span>
                ) : <Button size="sm" variant="ghost" onClick={() => { setFixing(k.id); setReason(""); }}>Corriger</Button>}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Une correction remet le mouvement « à traiter » avec une trace datée. La catégorie du livre reste modifiable dans le livre.</p>
        </details>
      )}
    </Panel>
  );
}
