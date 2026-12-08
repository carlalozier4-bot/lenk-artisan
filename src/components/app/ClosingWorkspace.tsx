import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Trash2 } from "lucide-react";
import { deleteClosingInput, getClosingInputs, saveClosingInput } from "@/lib/accounting-close.functions";
import { DEFAULT_DURATION, KIND_ACCOUNT_HINT, KIND_LABEL } from "@/lib/accounting-close";
import { libOf } from "@/lib/accounting";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Panel } from "./ui";

const fr = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fdate = (d: string) => d.split("-").reverse().join("/");
const num = (s: string) => Number(s.replace(",", ".")) || 0;
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="text-sm">{label}<div className="mt-1.5">{children}</div></label>;
const inp = "native-select w-full";

/** Saisies d'inventaire et d'ouverture : tout le reste (amortissements, échéanciers, paie, extournes, TVA) est calculé automatiquement. */
export function ClosingWorkspace({ company, year, locked }: { company: Company; year: number; locked: boolean }) {
  const read = useServerFn(getClosingInputs), save = useServerFn(saveClosingInput), del = useServerFn(deleteClosingInput), qc = useQueryClient();
  const q = useQuery({ queryKey: ["closing", company.id, year], queryFn: () => read({ data: { companyId: company.id, year } }) });
  const [error, setError] = useState(""), [opening, setOpening] = useState({ account: "", label: "", debit: "", credit: "" });
  const [loan, setLoan] = useState({ label: "", lender: "", principal: "", rate: "", start: "", months: "" }), [item, setItem] = useState({ kind: "stock" as "stock" | "fnp" | "fae" | "cca" | "pca", label: "", account: "310000", ht: "", vat: "" });
  const [asset, setAsset] = useState({ label: "", date: "", cost: "", years: "5", account: "215400" });
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ["closing", company.id] }); await qc.invalidateQueries({ queryKey: ["accounting", company.id] }); };
  const run = async (fn: () => Promise<unknown>) => { setError(""); try { await fn(); await refresh(); } catch (e) { setError(e instanceof Error ? e.message : "Action impossible."); } };
  const submit = (fn: () => Promise<unknown>) => (e: FormEvent) => { e.preventDefault(); void run(fn); };
  const c = company.id;
  if (q.isPending) return <p role="status">Chargement…</p>;
  if (q.error || !q.data) return <p role="alert" className="text-sm text-destructive">Données de clôture indisponibles.</p>;
  const d = q.data, totD = d.opening.reduce((s, r) => s + r.debit, 0), totC = d.opening.reduce((s, r) => s + r.credit, 0), diff = Math.round((totD - totC) * 100) / 100;
  const remove = (kind: "opening" | "loan" | "item" | "asset", id: string) => run(() => del({ data: { companyId: c, kind, id, year } }));
  const Del = ({ kind, id }: { kind: "opening" | "loan" | "item" | "asset"; id: string }) => <Button variant="ghost" size="sm" aria-label="Supprimer" disabled={locked && (kind === "opening" || kind === "item")} onClick={() => void remove(kind, id)}><Trash2 /></Button>;

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      <p className="rounded-md border border-border bg-muted/40 p-3 text-sm">Vous ne saisissez ici que ce qu'un comptable demanderait : bilan d'ouverture la première année, emprunts, stock final et régularisations. Les <strong>amortissements, échéanciers, paie, extournes, report à nouveau et règlement de TVA</strong> sont calculés automatiquement.{locked && " Exercice validé : ces données sont figées."}</p>

      <Panel title="Bilan d'ouverture" subtitle={`Première année d'utilisation uniquement : ensuite le report à nouveau est automatique depuis l'exercice ${year - 1}`}>
        <div className="space-y-3 p-5">
          <ul className="divide-y divide-border text-sm">{d.opening.length ? d.opening.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-3 py-2"><span className="font-mono">{r.account}</span><span className="min-w-0 flex-1 basis-40 text-muted-foreground">{r.label || libOf(r.account)}</span><span className="w-28 text-right tabular-nums">{r.debit ? `D ${fr(r.debit)}` : ""}</span><span className="w-28 text-right tabular-nums">{r.credit ? `C ${fr(r.credit)}` : ""}</span><Del kind="opening" id={r.id} /></li>) : <li className="py-2 text-muted-foreground">Aucune ligne. Exemples : 101000 Capital (crédit), 512000 Banque (débit), 164000 Emprunts (crédit).</li>}</ul>
          {d.opening.length > 0 && <p className={`text-sm ${diff === 0 ? "text-primary" : "text-destructive"}`}>{diff === 0 ? "Bilan d'ouverture équilibré." : `Déséquilibré de ${fr(Math.abs(diff))} € : les écritures ne seront pas générées tant que ce n'est pas corrigé.`}</p>}
          <form onSubmit={submit(() => save({ data: { kind: "opening", companyId: c, year, account: opening.account, label: opening.label, debit: num(opening.debit), credit: num(opening.credit) } }).then(() => setOpening({ account: "", label: "", debit: "", credit: "" })))} className="grid gap-3 sm:grid-cols-5">
            <Field label="Compte"><input className={inp} required inputMode="numeric" placeholder="101000" value={opening.account} onChange={(e) => setOpening({ ...opening, account: e.target.value })} /></Field>
            <Field label="Libellé"><input className={inp} value={opening.label} onChange={(e) => setOpening({ ...opening, label: e.target.value })} /></Field>
            <Field label="Débit"><input className={inp} inputMode="decimal" value={opening.debit} onChange={(e) => setOpening({ ...opening, debit: e.target.value })} /></Field>
            <Field label="Crédit"><input className={inp} inputMode="decimal" value={opening.credit} onChange={(e) => setOpening({ ...opening, credit: e.target.value })} /></Field>
            <div className="flex items-end"><Button type="submit" disabled={locked}>Ajouter</Button></div>
          </form>
        </div>
      </Panel>

      <Panel title="Immobilisations et amortissements" subtitle="Les achats cochés « immobilisation » (page TVA) sont repris automatiquement : amortissement linéaire au prorata du mois d'acquisition">
        <div className="space-y-3 p-5">
          <ul className="divide-y divide-border text-sm">{[...d.purchased, ...d.manualAssets.map((a) => ({ ...a, src: null, customized: true }))].length ? [...d.purchased, ...d.manualAssets.map((a) => ({ ...a, src: null as null, customized: true }))].map((a) => (
            <li key={`${a.src}-${a.id}`} className="flex flex-wrap items-center gap-3 py-2"><span className="min-w-0 flex-1 basis-48"><span className="font-medium">{a.label}</span><span className="block text-xs text-muted-foreground">{fdate(a.acquiredOn)} · compte {a.account} {libOf(a.account)} · {a.durationYears} ans{a.src && !a.customized ? " (durée par défaut)" : ""}</span></span><span className="tabular-nums">{fr(a.costHt)} € HT</span><span className="w-40 text-right tabular-nums text-muted-foreground">Dotation {year} : {fr(a.dotation)} €</span>{!a.src && <Del kind="asset" id={a.id} />}</li>
          )) : <li className="py-2 text-muted-foreground">Aucune immobilisation. Cochez vos achats de matériel dans la page TVA, ou ajoutez-en une ci-dessous.</li>}</ul>
          <form onSubmit={submit(() => save({ data: { kind: "asset", companyId: c, label: asset.label, acquiredOn: asset.date, costHt: num(asset.cost), durationYears: Math.round(num(asset.years)), account: asset.account, src: null, sourceId: null } }).then(() => setAsset({ label: "", date: "", cost: "", years: "5", account: "215400" })))} className="grid gap-3 sm:grid-cols-6">
            <Field label="Désignation"><input className={inp} required value={asset.label} onChange={(e) => setAsset({ ...asset, label: e.target.value })} /></Field>
            <Field label="Date d'acquisition"><input type="date" className={inp} required value={asset.date} onChange={(e) => setAsset({ ...asset, date: e.target.value })} /></Field>
            <Field label="Coût HT"><input className={inp} required inputMode="decimal" value={asset.cost} onChange={(e) => setAsset({ ...asset, cost: e.target.value })} /></Field>
            <Field label="Durée (ans)"><input className={inp} required inputMode="numeric" value={asset.years} onChange={(e) => setAsset({ ...asset, years: e.target.value })} /></Field>
            <Field label="Compte"><select className={inp} value={asset.account} onChange={(e) => setAsset({ ...asset, account: e.target.value, years: String(DEFAULT_DURATION[e.target.value] ?? 5) })}>{[["215400", "Matériel industriel"], ["218200", "Matériel de transport"], ["218300", "Matériel informatique"], ["218400", "Mobilier, outillage"], ["205000", "Logiciels"]].map(([a, l]) => <option key={a} value={a}>{a} {l}</option>)}</select></Field>
            <div className="flex items-end"><Button type="submit">Ajouter</Button></div>
          </form>
          <p className="text-xs text-muted-foreground">Une immobilisation achetée avant l'ouverture : ajoutez-la ici (coût et date d'origine) pour calculer sa dotation ; son coût et ses amortissements antérieurs figurent déjà dans le bilan d'ouverture.</p>
        </div>
      </Panel>

      <Panel title="Emprunts" subtitle="Échéancier calculé : déblocage, capital (164), intérêts (661), intérêts courus au 31/12 et extourne">
        <div className="space-y-3 p-5">
          <ul className="divide-y divide-border text-sm">{d.loans.length ? d.loans.map((l) => <li key={l.id} className="flex flex-wrap items-center gap-3 py-2"><span className="min-w-0 flex-1 basis-48"><span className="font-medium">{l.label}</span><span className="block text-xs text-muted-foreground">{l.lender} · {fr(l.principal)} € à {l.annualRate} % sur {l.months} mois depuis le {fdate(l.startDate)} · mensualité {fr(l.payment)} €</span></span><span className="text-right text-xs text-muted-foreground">{year} : capital {fr(l.principalYear)} € · intérêts {fr(l.interestYear)} €<br />Reste dû fin {year} : {fr(l.remaining)} €</span><Del kind="loan" id={l.id} /></li>) : <li className="py-2 text-muted-foreground">Aucun emprunt.</li>}</ul>
          <form onSubmit={submit(() => save({ data: { kind: "loan", companyId: c, label: loan.label, lender: loan.lender, principal: num(loan.principal), annualRate: num(loan.rate), startDate: loan.start, months: Math.round(num(loan.months)) } }).then(() => setLoan({ label: "", lender: "", principal: "", rate: "", start: "", months: "" })))} className="grid gap-3 sm:grid-cols-7">
            <Field label="Intitulé"><input className={inp} required value={loan.label} onChange={(e) => setLoan({ ...loan, label: e.target.value })} /></Field>
            <Field label="Banque"><input className={inp} value={loan.lender} onChange={(e) => setLoan({ ...loan, lender: e.target.value })} /></Field>
            <Field label="Capital emprunté"><input className={inp} required inputMode="decimal" value={loan.principal} onChange={(e) => setLoan({ ...loan, principal: e.target.value })} /></Field>
            <Field label="Taux annuel %"><input className={inp} required inputMode="decimal" value={loan.rate} onChange={(e) => setLoan({ ...loan, rate: e.target.value })} /></Field>
            <Field label="Déblocage"><input type="date" className={inp} required value={loan.start} onChange={(e) => setLoan({ ...loan, start: e.target.value })} /></Field>
            <Field label="Durée (mois)"><input className={inp} required inputMode="numeric" value={loan.months} onChange={(e) => setLoan({ ...loan, months: e.target.value })} /></Field>
            <div className="flex items-end"><Button type="submit">Ajouter</Button></div>
          </form>
        </div>
      </Panel>

      <Panel title={`Stocks et régularisations de fin d'exercice ${year}`} subtitle="Stock final, charges à payer, produits à recevoir, charges et produits constatés d'avance (extournés automatiquement au 1er janvier)">
        <div className="space-y-3 p-5">
          <ul className="divide-y divide-border text-sm">{d.items.length ? d.items.map((it) => <li key={it.id} className="flex flex-wrap items-center gap-3 py-2"><span className="min-w-0 flex-1 basis-48"><span className="font-medium">{KIND_LABEL[it.kind]}</span><span className="block text-xs text-muted-foreground">{it.label} · compte {it.account} {libOf(it.account)}</span></span><span className="tabular-nums">{fr(it.amountHt)} € HT{it.vat ? ` + ${fr(it.vat)} € TVA` : ""}</span><Del kind="item" id={it.id} /></li>) : <li className="py-2 text-muted-foreground">Aucune régularisation saisie.</li>}</ul>
          <form onSubmit={submit(() => save({ data: { kind: "item", companyId: c, year, itemKind: item.kind, label: item.label, account: item.account, amountHt: num(item.ht), vat: num(item.vat) } }).then(() => setItem({ ...item, label: "", ht: "", vat: "" })))} className="grid gap-3 sm:grid-cols-6">
            <Field label="Nature"><select className={inp} value={item.kind} onChange={(e) => { const k = e.target.value as typeof item.kind; setItem({ ...item, kind: k, account: KIND_ACCOUNT_HINT[k] }); }}>{(Object.keys(KIND_LABEL) as (keyof typeof KIND_LABEL)[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></Field>
            <Field label="Libellé"><input className={inp} required value={item.label} onChange={(e) => setItem({ ...item, label: e.target.value })} /></Field>
            <Field label={item.kind === "stock" ? "Compte de stock" : "Compte de charge / produit"}><input className={inp} required inputMode="numeric" value={item.account} onChange={(e) => setItem({ ...item, account: e.target.value })} /></Field>
            <Field label="Montant HT"><input className={inp} required inputMode="decimal" value={item.ht} onChange={(e) => setItem({ ...item, ht: e.target.value })} /></Field>
            <Field label="TVA (facultatif)"><input className={inp} inputMode="decimal" value={item.vat} onChange={(e) => setItem({ ...item, vat: e.target.value })} disabled={item.kind === "stock" || item.kind === "cca" || item.kind === "pca"} /></Field>
            <div className="flex items-end"><Button type="submit" disabled={locked}>Ajouter</Button></div>
          </form>
        </div>
      </Panel>

      <Panel title="Paie, TVA et report à nouveau" subtitle="Aucune saisie : tout est déduit de vos données">
        <ul className="list-disc space-y-1.5 px-9 py-4 text-sm"><li><strong>Paie :</strong> une écriture par mois à partir des pointages et taux des compagnons (rémunérations 641, charges patronales 645, personnel 421, organismes sociaux 431). Les virements de salaires et prélèvements URSSAF du relevé soldent ensuite 421 et 431.</li><li><strong>TVA :</strong> écriture de règlement à chaque échéance (collectée 44571, déductible 44566 / 44562, dette 44551 ou crédit 44567 reporté), TVA sur encaissements via 44574, autoliquidation de la sous-traitance, TVA estimée sur les dépenses de relevé non rapprochées.</li><li><strong>Report à nouveau :</strong> l'année suivante, les soldes de bilan (avec le détail clients et fournisseurs) et le résultat sont repris automatiquement.</li></ul>
      </Panel>
    </div>
  );
}
