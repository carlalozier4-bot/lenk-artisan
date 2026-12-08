import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, Plus, RotateCcw, Trash2, TrendingUp } from "lucide-react";
import { deleteBusiness, listBusiness, saveBusiness } from "@/lib/btp.functions";
import { CORPS_DETAT, OUVRAGES } from "@/lib/ouvrages-catalog";
import { ouvrageCorps, showsAll } from "@/lib/trades";
import { ouvrageRatios, type RatioTone } from "@/lib/ouvrage-ratios";
import { VAT_RATES, WORK_UNITS, isStale, itemValues, mergeCatalogue, revise, workPayload, type CatalogueItem, type WorkValues } from "@/lib/my-works";
import type { BusinessRow, Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, PageHeader, Panel, Status } from "./ui";
import { eur, num, pct } from "@/lib/fmt";

const tone = (t: RatioTone) => (t === "good" ? "success" : t === "watch" ? "warning" : t === "bad" ? "danger" : "neutral");
const RATE_KEY = "lenk-ouvrages-cout-horaire";
const readRate = () => { try { const v = Number(window.localStorage.getItem(RATE_KEY)); return v > 0 ? v : 35; } catch { return 35; } };
const today = () => new Date().toISOString().slice(0, 10);
const blank = (): WorkValues => ({ name: "", corps: "", unit: "m²", unitPrice: 0, labourHours: 0, materialCost: 0, vatRate: 20, priceDate: today() });
const fdate = (d: string) => (d ? new Date(d).toLocaleDateString("fr-FR") : "");
const toNum = (v: string) => { const n = Number(v.replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const ORIGIN = { standard: "Indicatif", modifie: "Mon prix", perso: "Mon ouvrage" } as const;

/**
 * Catalogue d'ouvrages : 141 ouvrages intégrés (prix indicatifs) que l'on peut modifier,
 * plus ses propres ouvrages. Un prix modifié remplace le prix indicatif dans le chiffrage et les devis.
 */
export function OuvragesLibrary({ company }: { company: Company }) {
  const list = useServerFn(listBusiness), save = useServerFn(saveBusiness), remove = useServerFn(deleteBusiness), qc = useQueryClient();
  const key = ["business", company.id, "works"];
  const query = useQuery({ queryKey: key, queryFn: () => list({ data: { companyId: company.id, table: "works" } }) });
  const [q, setQ] = useState(""), [corpsFilter, setCorpsFilter] = useState("tous"), [origin, setOrigin] = useState("tous"), [allCorps, setAllCorps] = useState(false), [rate, setRate] = useState<number>(() => readRate());
  const [editing, setEditing] = useState<{ item?: CatalogueItem; v: WorkValues } | null>(null);
  const [rev, setRev] = useState<{ materials: string; price: string } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");

  const catalogue = useMemo(() => mergeCatalogue(OUVRAGES, (query.data ?? []) as BusinessRow[]), [query.data]);
  // Métiers choisis : on ne propose que leurs corps d'état, sans jamais masquer vos propres ouvrages ni ceux que vous avez modifiés.
  const myCorps = useMemo(() => new Set(catalogue.filter((c) => c.origin !== "standard").map((c) => c.corps)), [catalogue]);
  const allowed = useMemo(() => (allCorps ? null : ouvrageCorps(company.trade_keys, myCorps)), [allCorps, company.trade_keys, myCorps]);
  const corpsList = useMemo(() => Array.from(new Set([...CORPS_DETAT, ...catalogue.map((c) => c.corps)])).filter((c) => !allowed || allowed.has(c)).sort(), [catalogue, allowed]);
  const shown = catalogue.filter((c) => (!allowed || c.origin !== "standard" || allowed.has(c.corps)) && (corpsFilter === "tous" || c.corps === corpsFilter) && (origin === "tous" || c.origin === origin) && `${c.name} ${c.corps} ${c.unit}`.toLowerCase().includes(q.toLowerCase()));

  function changeRate(v: string) {
    const n = toNum(v); setRate(n);
    try { if (n > 0) window.localStorage.setItem(RATE_KEY, String(n)); } catch { /* stockage indisponible : la valeur reste en mémoire */ }
  }
  const persist = (item: CatalogueItem | undefined, v: WorkValues) => save({ data: { table: "works", companyId: company.id, ...(item?.rowId ? { id: item.rowId } : {}), ...workPayload(v) } });

  async function submit(e: FormEvent) {
    e.preventDefault(); if (!editing) return;
    if (!editing.v.name.trim()) { setError("Donnez une désignation à l’ouvrage."); return; }
    setBusy(true); setError("");
    try { await persist(editing.item, { ...editing.v, priceDate: today() }); await qc.invalidateQueries({ queryKey: key }); setNotice(editing.item ? "Ouvrage mis à jour." : "Ouvrage ajouté au catalogue."); setEditing(null); }
    catch (err) { setError(err instanceof Error ? err.message : "Enregistrement impossible."); }
    finally { setBusy(false); }
  }
  async function del(i: CatalogueItem) {
    const restore = i.origin === "modifie";
    if (!window.confirm(restore ? `Rétablir le prix indicatif de « ${i.name} » ?` : `Supprimer « ${i.name} » de votre catalogue ? Les devis déjà faits ne changent pas.`)) return;
    if (!i.rowId) return;
    setError("");
    try { await remove({ data: { table: "works", companyId: company.id, id: i.rowId } }); await qc.invalidateQueries({ queryKey: key }); setNotice(restore ? "Prix indicatif rétabli." : "Ouvrage supprimé."); }
    catch (err) { setError(err instanceof Error ? err.message : "Opération impossible."); }
  }
  async function applyRevision() {
    if (!rev || shown.length === 0) return;
    setBusy(true); setError("");
    try {
      const date = today(), m = toNum(rev.materials), p = toNum(rev.price);
      for (let k = 0; k < shown.length; k += 8) await Promise.all(shown.slice(k, k + 8).map((i) => persist(i, revise(itemValues(i), m, p, date))));
      await qc.invalidateQueries({ queryKey: key }); setNotice(`${shown.length} ouvrage${shown.length > 1 ? "s" : ""} révisé${shown.length > 1 ? "s" : ""} le ${fdate(date)}.`); setRev(null);
    } catch (err) { setError(err instanceof Error ? err.message : "Révision impossible : certains prix ont pu être modifiés, vérifiez la liste."); await qc.invalidateQueries({ queryKey: key }); }
    finally { setBusy(false); }
  }
  const set = (patch: Partial<WorkValues>) => setEditing((c) => (c ? { ...c, v: { ...c.v, ...patch } } : c));
  const first = shown[0], preview = first && rev ? revise(itemValues(first), toNum(rev.materials), toNum(rev.price)) : null;

  return (
    <>
      <PageHeader pole="Commercial & Études" title="Ouvrages & Ratios" description="Modifiez n’importe quel prix du catalogue, ou ajoutez vos propres ouvrages : le chiffrage et les devis utilisent vos prix." actions={<Button onClick={() => { setError(""); setEditing({ v: blank() }); }}><Plus />Ajouter un ouvrage</Button>} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="min-w-[14rem] flex-1"><Label htmlFor="ouv-q">Rechercher</Label><Input id="ouv-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="carrelage, cloison, WC…" className="mt-1" /></div>
        {!showsAll(company.trade_keys) && <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={allCorps} onChange={(e) => { setAllCorps(e.target.checked); setCorpsFilter("tous"); }} />Afficher tous les corps d’état</label>}
        <div><Label htmlFor="ouv-corps">Corps d’état</Label><select id="ouv-corps" className="native-select mt-1" value={corpsFilter} onChange={(e) => setCorpsFilter(e.target.value)}><option value="tous">Tous</option>{corpsList.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
        <div><Label htmlFor="ouv-origin">Afficher</Label><select id="ouv-origin" className="native-select mt-1" value={origin} onChange={(e) => setOrigin(e.target.value)}><option value="tous">Tout</option><option value="standard">Prix indicatifs</option><option value="modifie">Mes prix modifiés</option><option value="perso">Mes ouvrages ajoutés</option></select></div>
        <div><Label htmlFor="ouv-rate">Coût horaire main-d’œuvre (€/h, charges comprises)</Label><Input id="ouv-rate" inputMode="decimal" value={String(rate)} onChange={(e) => changeRate(e.target.value)} className="mt-1 w-28" /></div>
        <Button variant="outline" disabled={shown.length === 0} onClick={() => { setError(""); setRev({ materials: "0", price: "0" }); }}><TrendingUp />Réviser les prix</Button>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">Ratios : matériaux = matériaux ÷ prix de vente ; main-d’œuvre = heures × coût horaire ÷ prix ; marge = ce qu’il reste. Seuils du tableau de bord : matériaux sous 25 %, marge au-dessus de 35 %.</p>
      {notice && <p role="status" className="mb-3 rounded-md border border-border p-3 text-sm">{notice}</p>}
      {error && !editing && !rev && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
      <Panel title={`${shown.length} ouvrage${shown.length > 1 ? "s" : ""}`}>
        <DataTable rows={shown} cols={[
          { key: "n", label: "Ouvrage", render: (o) => <span><span className="block font-medium">{o.name}</span><span className="text-xs text-muted-foreground">{o.corps} · {ORIGIN[o.origin]}</span></span> },
          { key: "u", label: "Unité", render: (o) => o.unit || "—" },
          { key: "p", label: "Prix HT", align: "right", render: (o) => eur(o.unitPrice) },
          { key: "h", label: "Heures / unité", align: "right", render: (o) => num(o.labourHours, 2) },
          { key: "m", label: "Matériaux HT / unité", align: "right", render: (o) => eur(o.materialCost) },
          { key: "rm", label: "Matériaux / prix", align: "right", render: (o) => { const r = ouvrageRatios(o, rate); return r.materials === null ? "—" : <Status tone={tone(r.materialsTone)}>{pct(r.materials)}</Status>; } },
          { key: "rl", label: "Main-d’œuvre / prix", align: "right", render: (o) => { const r = ouvrageRatios(o, rate); return r.labour === null ? "—" : pct(r.labour); } },
          { key: "rg", label: "Marge", align: "right", render: (o) => { const r = ouvrageRatios(o, rate); return r.margin === null ? "—" : <Status tone={tone(r.marginTone)}>{pct(r.margin)}</Status>; } },
          { key: "d", label: "Prix du", render: (o) => o.priceDate ? <span title={isStale(o.priceDate) ? "Prix de plus de 6 mois : à vérifier" : undefined}>{fdate(o.priceDate)}{isStale(o.priceDate) ? " ⚠" : ""}</span> : <span className="text-xs text-muted-foreground">indicatif</span> },
          { key: "a", label: "", align: "right", render: (o) => (
            <span className="inline-flex gap-1">
              <Button size="icon" variant="outline" aria-label={`Modifier ${o.name}`} onClick={() => { setError(""); setEditing({ item: o, v: itemValues(o) }); }}><Pencil /></Button>
              {o.origin === "modifie" && <Button size="icon" variant="ghost" aria-label={`Rétablir le prix indicatif de ${o.name}`} title="Rétablir le prix indicatif" onClick={() => void del(o)}><RotateCcw /></Button>}
              {o.origin === "perso" && <Button size="icon" variant="ghost" aria-label={`Supprimer ${o.name}`} onClick={() => void del(o)}><Trash2 /></Button>}
            </span>
          ) },
        ]} />
      </Panel>

      <Dialog open={!!editing} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing?.item ? "Modifier l’ouvrage" : "Ajouter un ouvrage"}</DialogTitle><DialogDescription>Les montants sont par unité. Votre prix remplace le prix indicatif ; la date du prix est mise à jour à l’enregistrement.</DialogDescription></DialogHeader>
          {editing && (
            <form onSubmit={submit} className="space-y-3">
              <div><Label htmlFor="mw-name">Désignation</Label><Input id="mw-name" required value={editing.v.name} onChange={(e) => set({ name: e.target.value })} className="mt-1" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label htmlFor="mw-c">Corps d’état</Label><Input id="mw-c" list="mw-corps-list" value={editing.v.corps} onChange={(e) => set({ corps: e.target.value })} placeholder="Mes ouvrages" className="mt-1" /><datalist id="mw-corps-list">{corpsList.map((c) => <option key={c} value={c} />)}</datalist></div>
                <div><Label htmlFor="mw-u">Unité</Label><select id="mw-u" className="native-select mt-1" value={editing.v.unit} onChange={(e) => set({ unit: e.target.value })}>{[...WORK_UNITS, ...(WORK_UNITS.includes(editing.v.unit as never) || !editing.v.unit ? [] : [editing.v.unit])].map((u) => <option key={u} value={u}>{u}</option>)}</select></div>
                <div><Label htmlFor="mw-p">Prix de vente HT (€)</Label><Input id="mw-p" inputMode="decimal" value={String(editing.v.unitPrice)} onChange={(e) => set({ unitPrice: toNum(e.target.value) })} className="mt-1" /></div>
                <div><Label htmlFor="mw-t">TVA</Label><select id="mw-t" className="native-select mt-1" value={editing.v.vatRate} onChange={(e) => set({ vatRate: Number(e.target.value) as 5.5 | 10 | 20 })}>{VAT_RATES.map((t) => <option key={t} value={t}>{String(t).replace(".", ",")} %</option>)}</select></div>
                <div><Label htmlFor="mw-h">Heures de main-d’œuvre</Label><Input id="mw-h" inputMode="decimal" value={String(editing.v.labourHours)} onChange={(e) => set({ labourHours: toNum(e.target.value) })} className="mt-1" /></div>
                <div><Label htmlFor="mw-m">Matériaux HT (€)</Label><Input id="mw-m" inputMode="decimal" value={String(editing.v.materialCost)} onChange={(e) => set({ materialCost: toNum(e.target.value) })} className="mt-1" /></div>
              </div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <Button type="submit" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!rev} onOpenChange={(o) => { if (!o) setRev(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Réviser les prix</DialogTitle><DialogDescription>S’applique aux {shown.length} ouvrages affichés (filtrez d’abord par corps d’état ou par recherche). Pourcentages : 8 pour +8 %, -3 pour -3 %. Les devis déjà créés ne changent pas.</DialogDescription></DialogHeader>
          {rev && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><Label htmlFor="rv-m">Matériaux (%)</Label><Input id="rv-m" inputMode="decimal" value={rev.materials} onChange={(e) => setRev({ ...rev, materials: e.target.value })} className="mt-1" /></div>
                <div><Label htmlFor="rv-p">Prix de vente (%)</Label><Input id="rv-p" inputMode="decimal" value={rev.price} onChange={(e) => setRev({ ...rev, price: e.target.value })} className="mt-1" /></div>
              </div>
              {first && preview && <p className="text-sm text-muted-foreground">Exemple : « {first.name} » passerait de {eur(first.unitPrice)} à {eur(preview.unitPrice)} (matériaux : {eur(first.materialCost)} → {eur(preview.materialCost)}).</p>}
              {shown.length > 40 && <p className="text-sm text-muted-foreground">Cela enregistre votre prix pour {shown.length} ouvrages : vous pourrez rétablir chacun d’eux individuellement.</p>}
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <Button disabled={busy || shown.length === 0} onClick={() => void applyRevision()}>{busy ? "Révision en cours…" : `Appliquer à ${shown.length} ouvrage${shown.length > 1 ? "s" : ""}`}</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
