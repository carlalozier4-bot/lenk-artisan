import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Trash2 } from "lucide-react";
import { deleteBusiness, listBusiness, saveBusiness } from "@/lib/btp.functions";
import { DANGEROUS_STATUSES, WASTE_FLUXES, toWasteLine, wasteIssues, wasteSummary, type WasteKind, type WasteLine } from "@/lib/waste";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import { eur, fdate } from "@/lib/fmt";

const t1 = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
const sel = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";

/** Registre de traçabilité des déchets de chantier : tri 7 flux et déchets dangereux (amiante, plomb, solvants). */
export function WasteWorkspace({ company }: { company: Company }) {
  const list = useServerFn(listBusiness), save = useServerFn(saveBusiness), remove = useServerFn(deleteBusiness), qc = useQueryClient();
  const [tab, setTab] = useState<WasteKind>("flux"), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const waste = useQuery({ queryKey: ["business", company.id, "waste_bsdd"], queryFn: () => list({ data: { companyId: company.id, table: "waste_bsdd" } }) });
  const projects = useQuery({ queryKey: ["business", company.id, "projects"], queryFn: () => list({ data: { companyId: company.id, table: "projects" } }) });
  const names = new Map((projects.data ?? []).map((p) => [p.id, p.name]));
  const lines = (waste.data ?? []).map((r) => toWasteLine(r as never));
  const shown = lines.filter((l) => l.kind === tab).sort((a, b) => b.date.localeCompare(a.date));
  const s = wasteSummary(lines);
  const where = (id: string | null) => (id ? names.get(id) ?? "Chantier" : "Dépôt central");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); setError("");
    const text = (k: string) => String(f.get(k) ?? "").trim();
    try {
      await save({ data: { table: "waste_bsdd", companyId: company.id, name: text("nature"), category: tab, status: text("status") || (tab === "dangereux" ? "Visa en attente" : "Évacué"), quantity: Number(f.get("quantity") || 0), amount: Number(f.get("cost") || 0), projectId: text("project") || null, entryDate: text("date") || undefined, details: { unit: text("unit") === "tonne" ? "tonne" : "kg", center: text("center"), bordereau: text("bordereau"), ced: text("ced") } } });
      await qc.invalidateQueries({ queryKey: ["business", company.id, "waste_bsdd"] }); setOpen(false);
    } catch (err) { setError(err instanceof Error ? err.message : "Enregistrement impossible"); } finally { setBusy(false); }
  }
  async function del(l: WasteLine) {
    if (!window.confirm(`Supprimer « ${l.nature} » du ${fdate(l.date)} ?`)) return;
    try { await remove({ data: { table: "waste_bsdd", companyId: company.id, id: l.id } }); await qc.invalidateQueries({ queryKey: ["business", company.id, "waste_bsdd"] }); } catch (err) { setError(err instanceof Error ? err.message : "Suppression impossible"); }
  }
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHeader pole={company.name} title="Chantiers & déchets" description="Registre de traçabilité : tri 7 flux (art. L. 541-21-2 du Code de l'environnement) et déchets dangereux (BSDA / Trackdéchets)." actions={<Button onClick={() => { setError(""); setOpen(true); }}><Plus />Ajouter un bordereau</Button>} />
      {waste.error && <p role="alert" className="mb-4 text-destructive">Le registre n'a pas pu être chargé.</p>}
      <KpiGrid>
        <Kpi label="Bordereaux" value={String(s.count)} hint={`${s.dangerousCount} déchet(s) dangereux`} />
        <Kpi label="Total évacué" value={`${t1(s.tonnes)} t`} hint={`dont ${t1(s.dangerousTonnes)} t dangereux`} />
        <Kpi label="Visas en attente" value={String(s.pendingVisas)} tone={s.pendingVisas ? "warning" : "success"} hint="Déchets dangereux à relancer" />
        <Kpi label="Coût d'évacuation HT" value={eur(s.costHt)} hint="Somme des coûts saisis" />
      </KpiGrid>
      <div className="mt-6"><Tabs value={tab} onValueChange={(v) => setTab(v as WasteKind)}><TabsList><TabsTrigger value="flux">Tri 7 flux</TabsTrigger><TabsTrigger value="dangereux">Déchets dangereux (amiante, plomb…)</TabsTrigger></TabsList></Tabs></div>
      <div className="mt-4"><Panel title={tab === "flux" ? "Registre tri 7 flux" : "Registre déchets dangereux"} subtitle={tab === "flux" ? "Date, chantier, flux, quantité, centre, bon de pesée" : "Nature, code CED, bordereau BSDA / Trackdéchets, visa"}>
        {waste.isPending ? <p role="status" className="p-4">Chargement…</p> : shown.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Aucun bordereau pour l'instant. Utilise « Ajouter un bordereau » à chaque évacuation.</p> :
          <DataTable<WasteLine> rows={shown} cols={[
            { key: "d", label: "Date", render: (l) => fdate(l.date) },
            { key: "c", label: "Chantier", render: (l) => where(l.projectId) },
            { key: "n", label: tab === "flux" ? "Flux" : "Nature & code CED", render: (l) => <span>{l.nature}{l.ced && <span className="block text-xs text-muted-foreground">CED {l.ced}</span>}</span> },
            { key: "q", label: "Quantité", align: "right", render: (l) => `${t1(l.quantity)} ${l.unit === "tonne" ? "t" : "kg"}` },
            { key: "ce", label: "Centre de traitement", render: (l) => l.center || "-" },
            { key: "b", label: tab === "flux" ? "Bon de pesée" : "Bordereau", render: (l) => l.bordereau || "-" },
            { key: "s", label: "Statut", render: (l) => { const i = wasteIssues(l); return <span><Status tone={i.length ? "warning" : "success"}>{l.status || "Évacué"}</Status>{i.length > 0 && <span className="mt-1 block text-xs text-warning">{i.join(" · ")}</span>}</span>; } },
            { key: "k", label: "Coût HT", align: "right", render: (l) => (l.costHt ? eur(l.costHt) : "-") },
            { key: "x", label: "", render: (l) => <Button size="icon" variant="ghost" aria-label="Supprimer" onClick={() => void del(l)}><Trash2 className="h-4 w-4" /></Button> },
          ]} />}
      </Panel></div>
      <div className="mt-6"><Panel title="Total par chantier" subtitle="Tonnage évacué et coût d'évacuation">
        {s.byProject.size === 0 ? <p className="p-4 text-sm text-muted-foreground">Rien à totaliser.</p> :
          <DataTable rows={[...s.byProject.entries()].map(([k, v]) => ({ k, ...v }))} cols={[
            { key: "n", label: "Chantier", render: (r) => where(r.k === "depot" ? null : r.k) },
            { key: "c", label: "Bordereaux", align: "right", render: (r) => String(r.count) },
            { key: "t", label: "Tonnage", align: "right", render: (r) => `${t1(r.tonnes)} t` },
            { key: "e", label: "Coût HT", align: "right", render: (r) => eur(r.costHt) },
          ]} />}
      </Panel></div>
      <p className="mt-4 text-xs text-muted-foreground">Le panneau de chantier réglementaire et l'envoi des bordereaux vers l'espace client ne sont pas encore reliés à ce registre. Un déchet dangereux se déclare aussi sur Trackdéchets : ce registre sert au suivi interne.</p>
      <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>{tab === "flux" ? "Nouveau bordereau (tri 7 flux)" : "Nouveau bordereau (déchet dangereux)"}</DialogTitle></DialogHeader>
        <form onSubmit={(e) => void submit(e)} className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="w-date">Date d'évacuation</Label><Input id="w-date" name="date" type="date" defaultValue={today} required /></div>
          <div className="space-y-1"><Label htmlFor="w-project">Chantier</Label><select id="w-project" name="project" className={sel} defaultValue=""><option value="">Dépôt central</option>{(projects.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          {tab === "flux" ? <div className="space-y-1"><Label htmlFor="w-nature">Flux</Label><select id="w-nature" name="nature" className={sel} required>{WASTE_FLUXES.map((f) => <option key={f}>{f}</option>)}</select></div>
            : <><div className="space-y-1"><Label htmlFor="w-nature">Nature du déchet</Label><Input id="w-nature" name="nature" placeholder="Amiante lié (plaques fibro-ciment)" required /></div>
              <div className="space-y-1"><Label htmlFor="w-ced">Code CED</Label><Input id="w-ced" name="ced" placeholder="17 06 05*" /></div></>}
          <div className="space-y-1"><Label htmlFor="w-q">Quantité</Label><Input id="w-q" name="quantity" type="number" step="0.01" min="0" required /></div>
          <div className="space-y-1"><Label htmlFor="w-u">Unité</Label><select id="w-u" name="unit" className={sel} defaultValue={tab === "flux" ? "tonne" : "kg"}><option value="tonne">tonne</option><option value="kg">kg</option></select></div>
          <div className="space-y-1"><Label htmlFor="w-c">Centre de traitement / filière</Label><Input id="w-c" name="center" placeholder="Plateforme de recyclage…" /></div>
          <div className="space-y-1"><Label htmlFor="w-b">{tab === "flux" ? "N° bon de pesée / dépôt" : "N° bordereau BSDA / Trackdéchets"}</Label><Input id="w-b" name="bordereau" /></div>
          {tab === "dangereux" ? <div className="space-y-1"><Label htmlFor="w-s">Statut de traçabilité</Label><select id="w-s" name="status" className={sel}>{DANGEROUS_STATUSES.map((x) => <option key={x}>{x}</option>)}</select></div> : <div className="space-y-1"><Label htmlFor="w-s">Devenir (recyclage)</Label><Input id="w-s" name="status" placeholder="Valorisé en sous-couche routière" /></div>}
          <div className="space-y-1"><Label htmlFor="w-k">Coût d'évacuation HT (€)</Label><Input id="w-k" name="cost" type="number" step="0.01" min="0" defaultValue="0" /></div>
          {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
          <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Annuler</Button><Button disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button></div>
        </form></DialogContent></Dialog>
    </>
  );
}
