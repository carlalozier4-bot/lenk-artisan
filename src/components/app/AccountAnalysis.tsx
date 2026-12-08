import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Sparkles } from "lucide-react";
import { analyzeStatement, getAnalysisOverview, startAnalysisCheckout } from "@/lib/ledger-analysis.functions";
import { mergeCategories, shares, type PostTotal } from "@/lib/account-analysis";
import { ANALYSIS_PACKS } from "@/lib/billing";
import { Button } from "@/components/ui/button";
import { AiProgress } from "./AiProgress";
import { DataTable, Kpi, KpiGrid, Panel, Status } from "./ui";
import { eur } from "@/lib/fmt";

export type StatementLite = { id: string; fileName: string; bank: string; periodStart: string | null; periodEnd: string | null; lines: number; status: string };
const COLORS = ["#2563eb", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#06b6d4", "#ec4899", "#84cc16", "#f97316", "#14b8a6", "#6366f1", "#eab308", "#64748b", "#d946ef", "#0ea5e9", "#a3a3a3"];
const SEV: Record<string, { tone: "info" | "warning" | "danger"; text: string }> = { info: { tone: "info", text: "Piste" }, attention: { tone: "warning", text: "À surveiller" }, alerte: { tone: "danger", text: "À traiter" } };
const fdate = (d: string) => d.split("-").reverse().join("/");

/** Classement horizontal animé : une barre par poste, nom et montant au-dessus (rien n'est tronqué, même sur mobile). */
function RankBars({ title, subtitle, items }: { title: string; subtitle: string; items: PostTotal[] }) {
  const rows = items.filter((i) => i.total > 0);
  const sig = rows.map((r) => `${r.name}:${r.total}`).join("|");
  const [ready, setReady] = useState(false), [hover, setHover] = useState("");
  useEffect(() => { setReady(false); const t = setTimeout(() => setReady(true), 60); return () => clearTimeout(t); }, [sig]);
  if (!rows.length) return null;
  const total = rows.reduce((s, r) => s + r.total, 0), max = Math.max(...rows.map((r) => r.total)), pct = shares(rows);
  return (
    <div className="min-w-0 rounded-lg border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="text-sm text-muted-foreground">{subtitle} <span className="font-semibold tabular-nums text-foreground">{eur(total)}</span></p>
      </div>
      <div className="mt-4 flex h-4 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={`Répartition : ${rows.map((r, i) => `${r.name} ${pct[i]} %`).join(", ")}`}>
        {rows.map((r, i) => <div key={r.name} onMouseEnter={() => setHover(r.name)} onMouseLeave={() => setHover("")} className="h-full transition-all duration-700 ease-out motion-reduce:transition-none" style={{ width: ready ? `${(r.total / total) * 100}%` : "0%", backgroundColor: COLORS[i % COLORS.length]!, opacity: hover && hover !== r.name ? 0.35 : 1 }} title={`${r.name} : ${eur(r.total)}`} />)}
      </div>
      <ul className="mt-5 space-y-4">
        {rows.map((r, i) => (
          <li key={r.name} onMouseEnter={() => setHover(r.name)} onMouseLeave={() => setHover("")} className={`transition-opacity ${hover && hover !== r.name ? "opacity-50" : ""}`}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2"><span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: COLORS[i % COLORS.length]! }} aria-hidden="true" /><span className="min-w-0 font-medium [overflow-wrap:anywhere]">{r.name}</span></span>
              <span className="shrink-0 tabular-nums"><span className="font-semibold">{eur(r.total)}</span><span className="ml-2 inline-block w-12 text-right text-xs text-muted-foreground">{pct[i]} %</span></span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full transition-all duration-700 ease-out motion-reduce:transition-none" style={{ width: ready ? `${Math.max(2, (r.total / max) * 100)}%` : "0%", transitionDelay: `${i * 60}ms`, backgroundColor: COLORS[i % COLORS.length]! }} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{r.count} ligne{r.count > 1 ? "s" : ""}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Bas de page du livre de comptes : analyse IA des relevés (dépenses par poste, camemberts, remarques). */
export function AccountAnalysis({ companyId, statements }: { companyId: string; statements: StatementLite[] }) {
  const overviewFn = useServerFn(getAnalysisOverview), analyzeFn = useServerFn(analyzeStatement), checkoutFn = useServerFn(startAnalysisCheckout);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["analyses", companyId], queryFn: () => overviewFn({ data: { companyId } }) });
  const [busyId, setBusyId] = useState(""), [error, setError] = useState(""), [pick, setPick] = useState("all");
  const [tick, setTick] = useState(0);
  useEffect(() => { if (!busyId) { setTick(0); return; } const t = setInterval(() => setTick((n) => Math.min(n + 1, 2)), 7000); return () => clearInterval(t); }, [busyId]);
  const analyses = useMemo(() => q.data?.analyses ?? [], [q.data]);
  const done = useMemo(() => new Map(analyses.map((a) => [a.statementId, a])), [analyses]);
  const shown = pick === "all" ? analyses : analyses.filter((a) => a.id === pick);
  const cats = useMemo(() => mergeCategories(shown.map((a) => a.categories)), [shown]);
  const exp = cats.filter((c) => c.kind === "achat"), inc = cats.filter((c) => c.kind === "recette");
  const expTotal = exp.reduce((s, c) => s + c.total, 0), incTotal = inc.reduce((s, c) => s + c.total, 0), expShares = shares(exp);
  const st = q.data?.status, left = st ? Math.max(0, st.free - st.used) + st.credits : 0;

  async function run(id: string) {
    setBusyId(id); setError("");
    try { await analyzeFn({ data: { companyId, statementId: id } }); await qc.invalidateQueries({ queryKey: ["analyses", companyId] }); setPick("all"); }
    catch (e) { setError(e instanceof Error ? e.message : "Analyse impossible."); } finally { setBusyId(""); }
  }
  async function buy(pack: keyof typeof ANALYSIS_PACKS) {
    setError("");
    try { const r = await checkoutFn({ data: { pack } }); if (r.url) window.location.href = r.url; } catch (e) { setError(e instanceof Error ? e.message : "Paiement indisponible."); }
  }

  return (
    <div className="mt-8 space-y-4">
      <Panel title="Analyse IA de vos relevés" subtitle="Où part l'argent de l'entreprise, et comment mieux le gérer"
        actions={st ? <Status tone={left > 0 ? "success" : "warning"}><Sparkles className="h-3 w-3" />{left} analyse{left > 1 ? "s" : ""} disponible{left > 1 ? "s" : ""}</Status> : undefined}>
        <div className="p-5 sm:p-6">
        <p className="mb-3 text-xs text-muted-foreground">L'IA classe chaque ligne du relevé par poste (carburant, assurances, énergie des locaux…), puis formule des remarques. Les totaux sont calculés par LENK OS, pas par l'IA. Vos {st?.free ?? 2} premières analyses sont offertes à l'inscription ; ensuite, 3 € l'analyse, 12 € les 6 ou 24 € les 12, sans abonnement. Un relevé n'est facturé qu'une fois.</p>
        {busyId && <AiProgress title="L’IA analyse votre relevé" active={tick} steps={[{ label: "Classement de chaque ligne par poste de dépense" }, { label: "Calcul des totaux et des parts" }, { label: "Rédaction des remarques pour améliorer vos comptes" }]} />}
        {q.isPending ? <p>Chargement…</p> : q.error ? <p role="alert" className="text-sm text-destructive">Analyses indisponibles.</p> : (
          <DataTable rows={statements} cols={[
            { key: "f", label: "Relevé", render: (s) => <span><span className="block font-medium">{s.fileName || "Relevé"}</span><span className="text-xs text-muted-foreground">{s.bank}{s.periodStart ? ` · du ${fdate(s.periodStart)}${s.periodEnd ? ` au ${fdate(s.periodEnd)}` : ""}` : ""} · {s.lines} lignes</span></span> },
            { key: "a", label: "", align: "right", render: (s) => done.has(s.id) ? <Status tone="success">Analysé</Status> : s.status === "en_lecture" ? <Status tone="warning">Lecture à reprendre</Status> : <Button size="sm" disabled={!!busyId || left < 1 || s.lines < 3} onClick={() => void run(s.id)}>{busyId === s.id ? "Analyse en cours…" : "Analyser avec l'IA"}</Button> },
          ]} />
        )}
        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {Object.values(ANALYSIS_PACKS).map((p) => <Button key={p.key} size="sm" variant="outline" onClick={() => void buy(p.key)}>{p.credits === 1 ? "1 analyse" : `Pack ${p.credits}`} · {(p.amount / 100).toFixed(2).replace(".", ",")} €</Button>)}
        </div>
        </div>
      </Panel>

      {analyses.length > 0 && (
        <Panel title="Dépenses de l'entreprise par poste" subtitle="Calculé à partir des lignes des relevés analysés"
          actions={<select aria-label="Relevé analysé" className="native-select w-full sm:w-56" value={pick} onChange={(e) => setPick(e.target.value)}><option value="all">Tous les relevés analysés</option>{analyses.map((a) => <option key={a.id} value={a.id}>{a.periodStart ? `Du ${fdate(a.periodStart)}` : "Relevé"}{a.periodEnd ? ` au ${fdate(a.periodEnd)}` : ""}</option>)}</select>}>
          <div className="space-y-5 p-5 sm:p-6">
            <KpiGrid>
              <Kpi label="Dépenses analysées" value={eur(expTotal)} tone="danger" />
              <Kpi label="Encaissements analysés" value={eur(incTotal)} tone="success" />
              <Kpi label="Solde net de la période" value={eur(incTotal - expTotal)} tone={incTotal - expTotal >= 0 ? "success" : "danger"} />
              <Kpi label="1er poste de dépense" value={exp[0] ? `${expShares[0]} %` : "—"} hint={exp[0]?.name ?? ""} />
            </KpiGrid>
            <div className="grid gap-5 xl:grid-cols-2">
              <RankBars title="Où part l'argent" subtitle="Total dépensé" items={exp} />
              <RankBars title="D'où vient l'argent" subtitle="Total encaissé" items={inc} />
            </div>
          </div>
        </Panel>
      )}

      {shown.some((a) => a.remarks.length || a.summary) && (
        <Panel title="Remarques de l'IA" subtitle="Des pistes à valider avec votre expert-comptable">
          <div className="space-y-6 p-5 sm:p-6">
            {shown.map((a) => <div key={a.id} className="space-y-2">
              {a.summary && <p className="text-sm leading-relaxed">{a.summary}</p>}
              {a.remarks.map((r, i) => <div key={i} className="rounded-md border border-border p-4"><div className="flex flex-wrap items-center gap-2"><Status tone={SEV[r.severity]?.tone ?? "info"}>{SEV[r.severity]?.text ?? "Piste"}</Status><span className="text-sm font-medium">{r.title}</span></div><p className="mt-1 text-sm text-muted-foreground">{r.detail}</p></div>)}
            </div>)}
          </div>
          <p className="px-5 pb-5 text-xs sm:px-6 sm:pb-6 text-muted-foreground">Analyse automatisée fournie à titre indicatif : elle ne remplace pas un expert-comptable. Vérifiez les classements avant toute décision.</p>
        </Panel>
      )}
    </div>
  );
}
