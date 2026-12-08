import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Download, ExternalLink } from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getTvaSources, setAssetMark, setTvaDueDay } from "@/lib/tva-declaration.functions";
import { computeCa12, countdown, declarationWithCarry, dueDateOf, evolution, guideBoxes, periodOf, tvaChecks, type Basis, type Periodicity } from "@/lib/tva-declaration";
import { buildTvaSheet, GUIDE_STEPS } from "@/lib/tva-pdf";
import { downloadBlob } from "@/lib/ledger-export";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";

const fr = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fdate = (d: string) => d.split("-").reverse().join("/");
const today = () => new Date().toISOString().slice(0, 10);
const nowY = new Date().getFullYear();
const pad2 = (n: number) => String(n).padStart(2, "0");

/** Guide de déclaration de TVA (CA3 mensuelle/trimestrielle ou CA12 annuelle) : montants préremplis, échéance en compte à rebours, évolution en direct. */
export function TvaWorkspace({ company }: { company: Company }) {
  const read = useServerFn(getTvaSources), mark = useServerFn(setAssetMark), saveDay = useServerFn(setTvaDueDay), qc = useQueryClient();
  const [year, setYear] = useState(nowY), [index, setIndex] = useState(Math.max(1, new Date().getMonth())), [basis, setBasis] = useState<Basis>("encaissements");
  const [autoRate, setAutoRate] = useState(20), [excl, setExcl] = useState<string[]>([]);
  const [manual, setManual] = useState({ immobilisations: "", startCredit: "", juillet: "", decembre: "" }), [dayInput, setDayInput] = useState("");
  const [copied, setCopied] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [now, setNow] = useState(() => new Date());
  const q = useQuery({ queryKey: ["tva-sources", company.id, year], queryFn: () => read({ data: { companyId: company.id, year } }) });
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const n = (s: string) => Number(s.replace(",", ".")) || 0;
  const src = q.data, periodicity = (src?.company.periodicity ?? company.tva_periodicity ?? "mensuelle") as Periodicity | "annuelle_simplifiee";
  const annual = periodicity === "annuelle_simplifiee", per: Periodicity = periodicity === "trimestrielle" ? "trimestrielle" : "mensuelle";
  const dueDay = src?.company.dueDay ?? null;

  const base = useMemo(() => src ? { basis, invoices: src.invoices, payments: src.payments, purchases: src.purchases, autoRate, autoExclude: excl, manual: { immobilisations: n(manual.immobilisations) } } : null, [src, basis, autoRate, excl, manual.immobilisations]); // eslint-disable-line react-hooks/exhaustive-deps
  const d = useMemo(() => base && !annual ? declarationWithCarry(base, per, year, per === "mensuelle" ? index : Math.ceil(index / 3), n(manual.startCredit)) : null, [base, annual, per, year, index, manual.startCredit]); // eslint-disable-line react-hooks/exhaustive-deps
  const ca12 = useMemo(() => base && annual ? computeCa12(base, year, { juillet: n(manual.juillet), decembre: n(manual.decembre) }, n(manual.startCredit)) : null, [base, annual, year, manual.juillet, manual.decembre, manual.startCredit]); // eslint-disable-line react-hooks/exhaustive-deps

  // Suivi en direct : période en cours et échéance à venir (indépendants de la période affichée dans le guide).
  const live = useMemo(() => {
    if (!base) return null;
    const t = new Date(), y = t.getFullYear(), m = t.getMonth() + 1;
    if (annual) {
      const c = computeCa12({ ...base, basis }, y, { juillet: 0, decembre: 0 });
      return { label: `exercice ${y}`, d: c.d, due: c.echeance, pending: false, sub: "Déclaration annuelle CA12" };
    }
    const cur = per === "mensuelle" ? m : Math.ceil(m / 3), prev = cur - 1;
    const curDecl = declarationWithCarry({ ...base, manual: { immobilisations: 0 } }, per, y, cur);
    const prevDue = prev >= 1 ? dueDateOf("ca3", periodOf(per, y, prev).to, dueDay) : null;
    const waiting = prev >= 1 && prevDue && today() <= prevDue;
    if (waiting) { const pd = declarationWithCarry({ ...base, manual: { immobilisations: 0 } }, per, y, prev); return { label: pd.period.label, d: pd, due: prevDue, pending: true, running: curDecl, sub: "À déposer" }; }
    return { label: curDecl.period.label, d: curDecl, due: dueDateOf("ca3", curDecl.period.to, dueDay), pending: false, sub: "Période en cours" };
  }, [base, annual, per, basis, dueDay]);
  const shown = live?.pending ? live.running ?? live.d : live?.d ?? null;
  const series = useMemo(() => shown ? evolution(shown, today()) : [], [shown]);

  if (q.isPending) return <p role="status">Chargement des données de TVA…</p>;
  if (q.error || !src || !base) return <p role="alert" className="text-sm text-destructive">Données de TVA indisponibles. Seul le propriétaire du compte peut préparer la déclaration.</p>;
  if (src.company.tvaRegime === "franchise") return (
    <>
      <PageHeader pole={company.name} title="Déclaration de TVA" />
      <Panel title="Vous êtes en franchise en base de TVA" subtitle="Aucune déclaration de TVA à déposer">
        <div className="space-y-3 p-5 text-sm">
          <p>Votre entreprise est en <strong>franchise en base (art. 293 B du CGI)</strong> : elle ne facture pas de TVA et ne dépose pas de déclaration. Ce guide s'active si vous passez au régime réel.</p>
          <Button asChild variant="outline"><Link to="/parametres">Modifier le statut</Link></Button>
        </div>
      </Panel>
    </>
  );

  const refresh = () => qc.invalidateQueries({ queryKey: ["tva-sources", company.id] });
  const toggleAsset = async (srcKey: "exp" | "op", id: string, asset: boolean) => { setError(""); try { await mark({ data: { companyId: company.id, src: srcKey, sourceId: id, asset } }); await refresh(); } catch { setError("Le marquage n'a pas été enregistré."); } };
  const saveDueDay = async () => { const v = dayInput.trim() === "" ? null : Number(dayInput); if (v !== null && (!Number.isInteger(v) || v < 1 || v > 31)) { setError("Le jour limite doit être compris entre 1 et 31."); return; } setError(""); try { await saveDay({ data: { companyId: company.id, dueDay: v } }); setDayInput(""); await refresh(); await qc.invalidateQueries({ queryKey: ["company"] }); } catch { setError("Le jour limite n'a pas été enregistré."); } };
  const copy = async (code: string, v: number) => { try { await navigator.clipboard.writeText(v.toFixed(2).replace(".", ",")); setCopied(code); setTimeout(() => setCopied(""), 1500); } catch { /* presse-papiers indisponible */ } };
  const co = { name: src.company.name, siret: src.company.siret };

  const sections = annual ? ca12!.boxes : guideBoxes(d!), checks = d ? tvaChecks(d) : [], dd = annual ? ca12!.d : d!;
  const due = annual ? ca12!.solde > 0 : d!.lTD > 0, amount = annual ? (ca12!.solde > 0 ? ca12!.solde : ca12!.excedent) : due ? d!.l32 : d!.l25;
  const periodTitle = annual ? `Exercice ${year}` : dd.period.label;
  const pdf = async () => {
    setBusy(true); setError("");
    try {
      const b = annual
        ? await buildTvaSheet(dd, co, "annuelle (CA12)", { title: "Declaration de TVA CA12 - fiche de preparation", boxes: ca12!.boxes, cards: [{ label: ca12!.solde > 0 ? "Solde a payer (ligne 33)" : "Excedent / credit", value: `${fr(amount)} EUR`, tone: ca12!.solde > 0 ? "bad" : "ok" }, { label: "TVA due de l'exercice (ligne 28)", value: `${fr(ca12!.tvaDue)} EUR` }, { label: "Acomptes verses", value: `${fr(ca12!.acomptesPayes)} EUR` }], steps: ["Connectez-vous sur impots.gouv.fr > Espace professionnel > Declarer la TVA.", "Choisissez le formulaire CA12 (3517-S) de l'exercice.", "Recopiez les montants dans l'ordre des sections I, II, III puis VI.", "Controlez les totaux calcules par le site, puis validez et payez le solde.", "Cochez les acomptes de juillet et decembre si la ligne 57 depasse 1 000 EUR."] })
        : await buildTvaSheet(dd, co, per);
      downloadBlob(b as BlobPart, `TVA_${dd.period.from}_${dd.period.to}.pdf`, "application/pdf");
    } catch { setError("La fiche PDF n'a pas pu être créée."); } finally { setBusy(false); }
  };
  const cd = live?.due ? countdown(live.due, now) : null;
  const urgent = cd && !cd.late && cd.days < 5;
  const monthsOptions = Array.from({ length: 12 }, (_, i) => periodOf("mensuelle", year, i + 1).label.split(" ")[0]);
  const periodPurchases = src.purchases.filter((p) => p.date >= dd.period.from && p.date <= dd.period.to && p.ttc - p.ht > 0.004);

  return (
    <>
      <PageHeader pole={company.name} title={annual ? "Déclaration de TVA (CA12)" : "Déclaration de TVA (CA3)"} description="Échéance, évolution en direct et montants préremplis case par case pour le site des impôts."
        actions={<Button onClick={() => void pdf()} disabled={busy}><Download />Fiche PDF</Button>} />
      {error && <p role="alert" className="mb-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}

      {live && shown && (
        <Panel title="Suivi en direct" subtitle={`${live.sub} · ${live.label}`}>
          <div className="grid gap-4 p-5 lg:grid-cols-[minmax(0,280px)_1fr]">
            <div className={`rounded-lg border p-4 ${urgent || cd?.late ? "border-amber-500/50 bg-amber-500/5" : "border-border"}`}>
              <div className="text-xs uppercase tracking-wide text-muted-foreground">{cd?.late ? "Échéance dépassée depuis" : "Date limite de dépôt dans"}</div>
              {cd ? (
                <>
                  <div className="mt-2 flex items-baseline gap-2 tabular-nums" aria-live="off">
                    <span className="text-4xl font-semibold">{cd.days}</span><span className="text-sm text-muted-foreground">j</span>
                    <span className="text-2xl font-medium">{pad2(cd.hours)}</span><span className="text-sm text-muted-foreground">h</span>
                    <span className="text-2xl font-medium">{pad2(cd.minutes)}</span><span className="text-sm text-muted-foreground">min</span>
                    <span className="text-lg text-muted-foreground">{pad2(cd.seconds)}s</span>
                  </div>
                  <div className="mt-2 text-sm">Échéance : <strong>{fdate(live.due as string)}</strong></div>
                </>
              ) : (
                <div className="mt-2 space-y-2 text-sm">
                  <p>Indiquez le jour limite de dépôt de votre entreprise (mentionné dans votre espace professionnel).</p>
                  <div className="flex gap-2"><input inputMode="numeric" aria-label="Jour limite de dépôt" placeholder="ex. 19" className="native-select w-24" value={dayInput} onChange={(e) => setDayInput(e.target.value)} /><Button size="sm" onClick={() => void saveDueDay()}>Enregistrer</Button></div>
                </div>
              )}
              {!annual && cd && <details className="mt-3 text-xs text-muted-foreground"><summary className="cursor-pointer">Modifier le jour limite ({dueDay})</summary><div className="mt-2 flex gap-2"><input inputMode="numeric" aria-label="Nouveau jour limite" className="native-select w-20" value={dayInput} onChange={(e) => setDayInput(e.target.value)} /><Button size="sm" variant="outline" onClick={() => void saveDueDay()}>Enregistrer</Button></div></details>}
            </div>
            <div className="min-w-0">
              <div className="mb-3 grid grid-cols-3 gap-3 text-sm">
                <div><div className="text-xs text-muted-foreground">TVA encaissée (collectée)</div><div className="text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{fr(shown.l16)} €</div></div>
                <div><div className="text-xs text-muted-foreground">TVA à déduire</div><div className="text-lg font-semibold tabular-nums text-info">{fr(shown.l20 + shown.l19Auto)} €</div></div>
                <div><div className="text-xs text-muted-foreground">{shown.l16 - shown.l20 - shown.l19Auto >= 0 ? "À payer à ce stade" : "Crédit à ce stade"}</div><div className="text-lg font-semibold tabular-nums">{fr(Math.abs(shown.l16 - shown.l20 - shown.l19Auto))} €</div></div>
              </div>
              <div className="h-56 w-full" role="img" aria-label="Évolution cumulée de la TVA encaissée et de la TVA à déduire sur la période en cours">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={series} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="date" tickFormatter={(v: string) => v.slice(8) + "/" + v.slice(5, 7)} fontSize={11} minTickGap={24} />
                    <YAxis fontSize={11} width={52} tickFormatter={(v: number) => `${Math.round(v)}`} />
                    <Tooltip formatter={(v) => `${fr(Number(v))} €`} labelFormatter={(l) => fdate(String(l))} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="collectee" name="TVA encaissée" stroke="#059669" strokeWidth={2.5} dot={false} />
                    <Line type="monotone" dataKey="deductible" name="TVA à déduire" stroke="#0284c7" strokeWidth={2.5} dot={false} />
                    <Line type="monotone" dataKey="net" name="Solde" stroke="#6b7280" strokeWidth={2} strokeDasharray="5 4" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </Panel>
      )}

      <div className="mt-4"><Panel title="1. Choisissez la déclaration à préparer" subtitle={`${annual ? "Réel simplifié (CA12 annuelle)" : per === "mensuelle" ? "Déclaration mensuelle (CA3)" : "Déclaration trimestrielle (CA3)"} — périodicité définie dans Paramètres › Statut`}>
        <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm">Année<select className="native-select mt-1.5 w-full" value={year} onChange={(e) => setYear(Number(e.target.value))}>{[nowY, nowY - 1, nowY - 2].map((y) => <option key={y}>{y}</option>)}</select></label>
          {!annual && <label className="text-sm">{per === "mensuelle" ? "Mois" : "Trimestre"}
            {per === "mensuelle"
              ? <select className="native-select mt-1.5 w-full" value={index} onChange={(e) => setIndex(Number(e.target.value))}>{monthsOptions.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
              : <select className="native-select mt-1.5 w-full" value={Math.ceil(index / 3)} onChange={(e) => setIndex((Number(e.target.value) - 1) * 3 + 1)}>{[1, 2, 3, 4].map((t) => <option key={t} value={t}>{t}{t === 1 ? "er" : "e"} trimestre</option>)}</select>}
          </label>}
          <label className="text-sm">TVA sur vos travaux exigible…<select className="native-select mt-1.5 w-full" value={basis} onChange={(e) => setBasis(e.target.value as Basis)}><option value="encaissements">À l'encaissement (cas général)</option><option value="debits">Sur les débits (option)</option></select></label>
        </div>
        <p className="px-5 pb-4 text-xs text-muted-foreground">{periodTitle}. {annual ? `Échéance de la CA12 : le 2e jour ouvré suivant le 1er mai, soit le ${fdate(ca12!.echeance)}.` : dueDay ? `Date limite : ${fdate(dueDateOf("ca3", dd.period.to, dueDay) as string)}.` : "Renseignez le jour limite de dépôt pour afficher l'échéance."}</p>
      </Panel></div>

      <div className="mt-4"><KpiGrid>
        <Kpi label={annual ? (ca12!.solde > 0 ? "Solde à payer (ligne 33)" : "Excédent de versement") : due ? "TVA à payer (ligne 32)" : "Crédit de TVA (ligne 25)"} value={`${fr(amount)} €`} tone={due ? "warning" : "success"} hint={annual ? "TVA due − acomptes versés" : due ? "Ligne 16 − ligne 23" : "À reporter automatiquement"} />
        <Kpi label="TVA brute collectée" value={`${fr(dd.l16)} €`} />
        <Kpi label="TVA déductible" value={`${fr(dd.l23)} €`} />
      </KpiGrid></div>

      {dd.flags.length > 0 && <div className="mt-4 space-y-2">{dd.flags.map((f, i) => <p key={i} role={f.level === "warn" ? "alert" : "status"} className={`rounded-md border p-3 text-sm ${f.level === "warn" ? "border-amber-500/40 bg-amber-500/5" : "border-border"}`}>{f.text}</p>)}</div>}

      <div className="mt-4"><Panel title="2. Vos réglages" subtitle="Les lignes 19 et 22 sont calculées ; ces champs ne servent qu'aux ajustements">
        <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm">{annual ? "Crédit antérieur (ligne 24)" : "Crédit de TVA au 1er janvier"}<input inputMode="decimal" className="native-select mt-1.5 w-full" placeholder="0,00" value={manual.startCredit} onChange={(e) => setManual({ ...manual, startCredit: e.target.value })} /><span className="mt-1 block text-xs text-muted-foreground">{annual ? "Crédit reporté de l'exercice précédent." : `Crédit reporté de l'année précédente. Ensuite le report est automatique${d && d.carry > 0 ? ` (ici ${fr(d.carry)} € en ligne 22)` : ""}.`}</span></label>
          <label className="text-sm">Ajustement immobilisations (ligne {annual ? "23" : "19"})<input inputMode="decimal" className="native-select mt-1.5 w-full" placeholder="0,00" value={manual.immobilisations} onChange={(e) => setManual({ ...manual, immobilisations: e.target.value })} /><span className="mt-1 block text-xs text-muted-foreground">En plus des achats cochés ci-dessous.</span></label>
          <label className="text-sm">Taux de l'autoliquidation reçue<select className="native-select mt-1.5 w-full" value={autoRate} onChange={(e) => setAutoRate(Number(e.target.value))}><option value={20}>20 % (neuf, général)</option><option value={10}>10 % (rénovation)</option><option value={5.5}>5,5 % (rénovation énergétique)</option></select></label>
          {annual && <>
            <label className="text-sm">Acompte de juillet versé<input inputMode="decimal" className="native-select mt-1.5 w-full" placeholder="0,00" value={manual.juillet} onChange={(e) => setManual({ ...manual, juillet: e.target.value })} /></label>
            <label className="text-sm">Acompte de décembre versé<input inputMode="decimal" className="native-select mt-1.5 w-full" placeholder="0,00" value={manual.decembre} onChange={(e) => setManual({ ...manual, decembre: e.target.value })} /></label>
          </>}
        </div>
        {annual && ca12!.prochains && <p className="px-5 pb-4 text-xs text-muted-foreground">Acomptes de l'exercice suivant (ligne 57 = {fr(ca12!.tvaDue)} €) : {fr(ca12!.prochains.juillet)} € avant le 15 juillet (55 %) et {fr(ca12!.prochains.decembre)} € avant le 15 décembre (40 %).</p>}
      </Panel></div>

      <div className="mt-4"><Panel title="3. Pas à pas sur impots.gouv.fr" subtitle="Les cases sont dans l'ordre du formulaire">
        <ol className="list-decimal space-y-1.5 px-9 pb-2 pt-4 text-sm">{(annual ? ["Connectez-vous sur impots.gouv.fr > Espace professionnel > « Déclarer la TVA ».", "Choisissez le formulaire CA12 (3517-S) de l'exercice.", "Recopiez les montants dans l'ordre : sections I, II, III puis VI.", "Contrôlez les totaux calculés par le site, validez et payez le solde.", "Cochez les acomptes de juillet et décembre de l'année suivante si la ligne 57 dépasse 1 000 €."] : GUIDE_STEPS).map((s) => <li key={s}>{s}</li>)}</ol>
        <div className="px-5 pb-4"><Button asChild variant="outline" size="sm"><a href="https://www.impots.gouv.fr/professionnel" target="_blank" rel="noopener noreferrer"><ExternalLink />Ouvrir l'espace professionnel</a></Button></div>
      </Panel></div>

      {sections.map((s) => (
        <div key={s.section} className="mt-4"><Panel title={s.section}>
          <div className="divide-y divide-border">{s.boxes.map((b) => {
            const val = b.tva ?? b.amount ?? 0, empty = val === 0 && (b.ht ?? 0) === 0;
            return (
              <div key={b.code} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="inline-flex h-8 min-w-12 items-center justify-center rounded-md bg-muted px-2 font-mono text-xs font-semibold">{b.code}</span>
                <div className="min-w-0 flex-1 basis-56"><div className="font-medium">{b.label}</div>{b.note && <div className="text-xs text-muted-foreground">{b.note}</div>}</div>
                {b.ht !== undefined && <div className="text-right text-xs text-muted-foreground">Base HT<div className="text-sm font-medium text-foreground">{fr(b.ht)} €</div></div>}
                <div className="min-w-24 text-right">{empty ? <span className="text-xs text-muted-foreground">laisser vide</span> : <span className="font-semibold tabular-nums">{fr(val)} €</span>}</div>
                <Button variant="ghost" size="sm" disabled={empty} aria-label={`Copier la case ${b.code}`} onClick={() => void copy(b.code, val)}><Copy />{copied === b.code ? "Copié" : "Copier"}</Button>
              </div>
            );
          })}</div>
        </Panel></div>
      ))}

      {checks.length > 0 && <div className="mt-4"><Panel title="4. Contrôles avant de valider">
        <ul className="divide-y divide-border">{checks.map((c) => <li key={c.label} className="flex flex-wrap items-start gap-3 px-5 py-3 text-sm"><Status tone={c.ok ? "success" : "warning"}>{c.ok ? "Conforme" : "À vérifier"}</Status><div className="min-w-0 flex-1 basis-56"><div className="font-medium">{c.label}</div><div className="text-xs text-muted-foreground">{c.detail}</div></div></li>)}</ul>
      </Panel></div>}

      <div className="mt-4"><Panel title="Achats avec TVA de la période" subtitle="Cochez les immobilisations (matériel, véhicules, engins) : leur TVA va en ligne 19 (CA3) ou 23 (CA12)">
        <ul className="divide-y divide-border">{periodPurchases.length ? periodPurchases.map((p) => (
          <li key={`${p.src}:${p.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
            <label className="flex min-w-0 flex-1 basis-56 items-center gap-3"><input type="checkbox" checked={Boolean(p.isAsset)} onChange={(e) => void toggleAsset(p.src, p.id, e.target.checked)} /><span className="min-w-0"><span className="font-medium">{p.supplier || "Fournisseur"}</span> — {p.label}<span className="block text-xs text-muted-foreground">{fdate(p.date)} · {p.category}{p.ht >= 500 && p.category === "Engins" ? " · immobilisation probable" : ""}</span></span></label>
            <span className="tabular-nums">{fr(p.ttc - p.ht)} € de TVA</span>
          </li>)) : <li className="px-5 py-4 text-sm text-muted-foreground">Aucun achat avec TVA sur cette période.</li>}</ul>
      </Panel></div>

      {dd.autoReceived.length > 0 && <div className="mt-4"><Panel title="Sous-traitance reçue en autoliquidation" subtitle="Décochez celles qui ne relèvent pas de l'autoliquidation">
        <ul className="divide-y divide-border">{dd.autoReceived.map((a) => <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm"><input type="checkbox" checked aria-label={`Exclure ${a.supplier}`} onChange={() => setExcl([...excl, a.id])} /><span className="min-w-0 flex-1 basis-48">{a.supplier || "Sous-traitant"} — {a.label}</span><span className="tabular-nums">{fr(a.ht)} € HT → {fr(a.tva)} €</span></li>)}</ul>
      </Panel></div>}

      <div className="mt-4"><Panel title="Détail de la TVA collectée" subtitle={`${dd.lines.length} ligne(s) sur la période`}>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="px-5 py-2">Date</th><th className="px-3 py-2">Facture</th><th className="px-3 py-2">Client</th><th className="px-3 py-2 text-right">HT</th><th className="px-5 py-2 text-right">TVA</th></tr></thead>
          <tbody>{dd.lines.length ? dd.lines.map((l, i) => <tr key={i} className="border-b last:border-0"><td className="px-5 py-2">{fdate(l.date)}</td><td className="px-3 py-2">{l.invoice}<div className="text-xs text-muted-foreground">{l.why}</div></td><td className="px-3 py-2">{l.client}</td><td className="px-3 py-2 text-right tabular-nums">{fr(l.ht)} €</td><td className="px-5 py-2 text-right tabular-nums">{fr(l.tva)} €</td></tr>) : <tr><td colSpan={5} className="px-5 py-4 text-muted-foreground">Aucune TVA collectée sur cette période.</td></tr>}</tbody></table></div>
      </Panel></div>
      <p className="mt-4 text-xs text-muted-foreground">Préparation indicative : l'entreprise reste responsable de sa déclaration. Numéros de cases vérifiés sur les formulaires officiels CA3 2026 et CA12 2025 : contrôlez le libellé à l'écran. En cas de doute (immobilisations, taux particuliers, régularisations), faites valider par votre comptable.</p>
    </>
  );
}
