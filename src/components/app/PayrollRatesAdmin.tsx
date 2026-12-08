import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { deletePayrollRateSet, listPayrollRateSets, savePayrollRateSet } from "@/lib/admin.functions";
import { RATE_LABELS, type Rates } from "@/lib/payroll";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel } from "./ui";

const fdate = (d: string) => d.split("-").reverse().join("/");
const keys = Object.keys(RATE_LABELS) as (keyof Rates)[];
const groups = [...new Set(keys.map((k) => RATE_LABELS[k].group))];

/** Administration des taux de paie (communs à toutes les entreprises) : un jeu par date d'effet ; le bulletin prend le jeu du mois concerné. */
export function PayrollRatesAdmin() {
  const list = useServerFn(listPayrollRateSets), save = useServerFn(savePayrollRateSet), del = useServerFn(deletePayrollRateSet), qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-rate-sets"], queryFn: () => list(), retry: false });
  const [sel, setSel] = useState(""), [form, setForm] = useState<{ from: string; label: string; verifiedOn: string; sources: string; rates: Record<string, string> } | null>(null), [msg, setMsg] = useState(""), [newFrom, setNewFrom] = useState("");
  const sets = q.data?.sets ?? [];
  useEffect(() => { if (!sel && sets.length) setSel(sets[sets.length - 1]!.from); }, [sets, sel]);
  useEffect(() => {
    const s = sets.find((x) => x.from === sel);
    if (s) setForm({ from: s.from, label: s.label, verifiedOn: s.verifiedOn, sources: s.sources.join("\n"), rates: Object.fromEntries(keys.map((k) => [k, String(s.rates[k])])) });
  }, [sel, q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ["admin-rate-sets"] }); await qc.invalidateQueries({ queryKey: ["payroll"] }); };
  const run = async (fn: () => Promise<unknown>, ok: string) => { setMsg(""); try { await fn(); await refresh(); setMsg(ok); } catch (e) { setMsg(e instanceof Error ? e.message : "Enregistrement impossible."); } };
  const payload = (f: NonNullable<typeof form>) => ({ from: f.from, label: f.label, verifiedOn: f.verifiedOn, sources: f.sources.split("\n").map((x) => x.trim()).filter(Boolean), rates: Object.fromEntries(keys.map((k) => [k, Number((f.rates[k] ?? "").replace(",", "."))])) });
  const onSave = (ev: FormEvent) => { ev.preventDefault(); if (form) void run(() => save({ data: payload(form) }), "Taux enregistrés. Les bulletins non validés se recalculent avec « Calculer les bulletins du mois »."); };
  const duplicate = () => { if (!form || !/^\d{4}-\d{2}-01$/.test(newFrom)) { setMsg("Choisissez le 1er jour du mois d'entrée en vigueur."); return; } const y = newFrom.slice(0, 4); void run(async () => { await save({ data: { ...payload(form), from: newFrom, label: `Taux au ${fdate(newFrom)}`, verifiedOn: new Date().toISOString().slice(0, 10) } }); setSel(newFrom); void y; }, "Nouveau jeu créé à partir du précédent : mettez à jour les valeurs qui changent, puis enregistrez."); };
  if (q.isPending) return <p role="status" className="p-4">Chargement des taux…</p>;
  if (q.error) return <p role="alert" className="p-4 text-sm text-destructive">Taux indisponibles.</p>;
  return (
    <Panel title="Taux de paie (toutes les entreprises)" subtitle="Un jeu de taux par date d'effet. Chaque bulletin applique le jeu du mois concerné ; les bulletins déjà validés restent figés.">
      <div className="space-y-4 p-4 text-sm">
        {msg && <p role="status">{msg}</p>}
        <div className="flex flex-wrap items-end gap-3">
          <label>Jeu de taux<select className="native-select mt-1.5 block" value={sel} onChange={(e) => setSel(e.target.value)}>{sets.map((s) => <option key={s.from} value={s.from}>{fdate(s.from)} - {s.label}{s.source === "code" ? " (par défaut)" : ""}</option>)}</select></label>
          <label>Nouveau jeu à partir de celui-ci, entrant en vigueur le<Input type="date" className="mt-1.5 h-9 w-44" value={newFrom} onChange={(e) => setNewFrom(e.target.value)} /></label>
          <Button size="sm" variant="outline" type="button" onClick={duplicate}>Créer le nouveau jeu</Button>
          {form && sets.find((x) => x.from === sel)?.source === "base" && <Button size="sm" variant="outline" type="button" onClick={() => { if (window.confirm("Supprimer ce jeu de taux ?")) void run(async () => { await del({ data: { from: sel } }); setSel(""); }, "Jeu supprimé."); }}>Supprimer ce jeu</Button>}
        </div>
        {form && <form onSubmit={onSave} className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <label>Libellé<Input className="mt-1.5" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} /></label>
            <label>Date de dernière vérification<Input type="date" className="mt-1.5" value={form.verifiedOn} onChange={(e) => setForm({ ...form, verifiedOn: e.target.value })} /></label>
            <label className="sm:col-span-3">Sources (une par ligne)<textarea className="mt-1.5 w-full rounded-md border bg-background p-2 text-sm" rows={3} value={form.sources} onChange={(e) => setForm({ ...form, sources: e.target.value })} /></label>
          </div>
          {groups.map((g) => <fieldset key={g}><legend className="mb-2 font-semibold">{g}</legend><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {keys.filter((k) => RATE_LABELS[k].group === g).map((k) => <label key={k} className="text-xs">{RATE_LABELS[k].label}{RATE_LABELS[k].unit ? ` (${RATE_LABELS[k].unit})` : ""}<Input inputMode="decimal" className="mt-1 h-9" value={form.rates[k] ?? ""} onChange={(e) => setForm({ ...form, rates: { ...form.rates, [k]: e.target.value } })} /></label>)}
          </div></fieldset>)}
          <Button type="submit">Enregistrer ce jeu de taux</Button>
        </form>}
        <p className="text-xs text-muted-foreground">Chaque 1er janvier : créez un jeu à partir du précédent, modifiez le plafond de la Sécurité sociale (PASS), le SMIC et les taux qui changent, puis enregistrez. Une tâche planifiée vérifie les taux en ligne chaque trimestre et vous remet un rapport des changements.</p>
      </div>
    </Panel>
  );
}
