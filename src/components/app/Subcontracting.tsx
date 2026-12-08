import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, MessageCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addWorkerMissingPunch, createWorkerInvitation, getWorkerStatements, getWorkersBoard, listWorkers, revokeWorkerAccess, saveWorker, setWorkerStatus, validateWorkerDay } from "@/lib/external.functions";
import { listSitePhotos } from "@/lib/photos.functions";
import { KIND_LABEL, complianceIssues, fieldsFor, type WorkerKind } from "@/lib/external";
import { PUNCH_KINDS, PUNCH_LABELS, formatDuration, parisTime, type PunchKind } from "@/lib/punch";
import type { Company } from "@/types/btp";
import { PageHeader, Panel } from "./ui";
import { PhotoGrid } from "./SitePhotos";
import { buildStatementPdf, computeStatement, type StatementInput } from "@/lib/worker-statement";
import { downloadBlob } from "@/lib/ledger-export";

type W = Record<string, unknown> & { id: string; kind: WorkerKind; status: string; display_name: string; project_ids: string[]; access: "actif" | "invite" | "aucun" };
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const str = (v: unknown) => (v == null ? "" : String(v));
const frDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const ACCESS = { actif: "Accès actif", invite: "Lien envoyé, pas encore utilisé", aucun: "Pas d’accès" } as const;
const LEVEL = { expired: "bg-red-100 text-red-800", soon: "bg-amber-100 text-amber-800", missing: "bg-slate-200 text-slate-700" } as const;

/** Sous-traitance & Extras : fiches complètes, accès par lien (pointage et photos seulement), contrôle des heures. */
export function Subcontracting({ company }: { company: Company }) {
  return (
    <>
      <PageHeader pole={company.name} title="Sous-traitance & Extras" description="Fiches complètes, contrôle des pièces obligatoires, et un espace limité au pointage et aux photos des chantiers qui les concernent." />
      <Tabs defaultValue="sous_traitant">
        <TabsList className="mb-4"><TabsTrigger value="sous_traitant">Sous-traitants</TabsTrigger><TabsTrigger value="extra">Extras</TabsTrigger><TabsTrigger value="suivi">Pointages & photos</TabsTrigger><TabsTrigger value="decomptes">Décomptes du mois</TabsTrigger></TabsList>
        <TabsContent value="sous_traitant"><WorkerList company={company} kind="sous_traitant" /></TabsContent>
        <TabsContent value="extra"><WorkerList company={company} kind="extra" /></TabsContent>
        <TabsContent value="suivi"><Tracking company={company} /></TabsContent>
        <TabsContent value="decomptes"><Statements company={company} /></TabsContent>
      </Tabs>
    </>
  );
}

function WorkerList({ company, kind }: { company: Company; kind: WorkerKind }) {
  const listFn = useServerFn(listWorkers), statusFn = useServerFn(setWorkerStatus), inviteFn = useServerFn(createWorkerInvitation), revokeFn = useServerFn(revokeWorkerAccess), qc = useQueryClient();
  const key = ["workers", company.id];
  const q = useQuery({ queryKey: key, queryFn: () => listFn({ data: { companyId: company.id } }), retry: false });
  const [editing, setEditing] = useState<W | "new" | null>(null), [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [link, setLink] = useState<{ id: string; url: string } | null>(null), [archived, setArchived] = useState(false);
  const list = ((q.data?.workers ?? []) as unknown as W[]).filter((w) => w.kind === kind && (archived ? w.status === "archive" : w.status === "actif"));

  async function run(action: () => Promise<unknown>, ok = "") {
    setBusy(true); setMessage("");
    try { await action(); await qc.invalidateQueries({ queryKey: key }); if (ok) setMessage(ok); }
    catch (err) { setMessage(err instanceof Error ? err.message : "Action impossible"); }
    finally { setBusy(false); }
  }
  const whatsapp = (url: string, name: string) => `https://wa.me/?text=${encodeURIComponent(`Bonjour ${name}, voici ton accès ${company.name} pour pointer et envoyer les photos de chantier : ${url}\nPar la suite, tu te connectes ici : ${window.location.origin}/mon-espace`)}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button onClick={() => setEditing("new")}><Plus />{kind === "sous_traitant" ? "Ajouter un sous-traitant" : "Ajouter un extra"}</Button>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />Voir les archivés</label>
      </div>
      {message && <p role="status" className="text-sm">{message}</p>}
      {q.isError && <p role="alert">Fiches indisponibles.</p>}
      {q.isSuccess && list.length === 0 && <p className="text-sm text-muted-foreground">{archived ? "Aucune fiche archivée." : `Aucun ${KIND_LABEL[kind].toLowerCase()} pour l’instant.`}</p>}
      <ul className="space-y-3">
        {list.map((w) => {
          const issues = complianceIssues(kind, w as Record<string, string | null>, today());
          const projects = (q.data?.projects ?? []).filter((p) => w.project_ids.includes(p.id));
          return (
            <li key={w.id} className="space-y-2 rounded-lg border bg-card p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><p className="font-semibold">{w.display_name}</p><p className="text-muted-foreground">{[str(w["trade"]), str(w["phone"]), str(w["email"])].filter(Boolean).join(" · ") || "Coordonnées à compléter"}</p></div>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{ACCESS[w.access]}</span>
              </div>
              {issues.length > 0 && <div className="flex flex-wrap gap-1">{issues.map((i) => <span key={i.label} className={`rounded-full px-2 py-0.5 text-xs ${LEVEL[i.level]}`}>{i.label}</span>)}</div>}
              <p className="text-xs text-muted-foreground">Chantiers : {projects.length ? projects.map((p) => p.name).join(", ") : "aucun attribué"}</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setEditing(w)}>Modifier la fiche</Button>
                {w.status === "actif" && w.access === "aucun" && <Button size="sm" disabled={busy} onClick={() => run(async () => { const r = await inviteFn({ data: { companyId: company.id, workerId: w.id } }); setLink({ id: w.id, url: r.link }); }, "Lien créé : copiez-le ou envoyez-le par WhatsApp.")}>Envoyer le lien d’accès</Button>}
                {w.status === "actif" && w.access === "invite" && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(async () => { const r = await inviteFn({ data: { companyId: company.id, workerId: w.id } }); setLink({ id: w.id, url: r.link }); }, "Nouveau lien créé (l’ancien ne fonctionne plus).")}>Nouveau lien</Button>}
                {w.access !== "aucun" && <Button size="sm" variant="outline" disabled={busy} onClick={() => { if (window.confirm(`Retirer l’accès de ${w.display_name} ? Ses pointages et photos restent enregistrés.`)) void run(() => revokeFn({ data: { companyId: company.id, workerId: w.id } }), "Accès retiré."); }}>Retirer l’accès</Button>}
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => statusFn({ data: { companyId: company.id, workerId: w.id, status: w.status === "actif" ? "archive" : "actif" } }), w.status === "actif" ? "Fiche archivée : l’accès est coupé." : "Fiche réactivée.")}>{w.status === "actif" ? "Archiver" : "Réactiver"}</Button>
              </div>
              {link?.id === w.id && (
                <div className="space-y-2 rounded-md border p-3">
                  <p className="break-all font-mono text-xs">{link.url}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard?.writeText(link.url); setMessage("Lien copié."); }}><Copy />Copier</Button>
                    <Button size="sm" variant="outline" asChild><a href={whatsapp(link.url, w.display_name)} target="_blank" rel="noreferrer"><MessageCircle />WhatsApp</a></Button>
                  </div>
                  <p className="text-xs text-muted-foreground">Valable 7 jours, une seule fois. Cet espace ne permet que de pointer et d’envoyer des photos des chantiers attribués.</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {editing && <WorkerForm company={company} kind={kind} worker={editing === "new" ? null : editing} projects={q.data?.projects ?? []} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await qc.invalidateQueries({ queryKey: key }); setMessage("Fiche enregistrée."); }} />}
    </div>
  );
}

function WorkerForm({ company, kind, worker, projects, onClose, onSaved }: { company: Company; kind: WorkerKind; worker: W | null; projects: Array<{ id: string; name: string }>; onClose: () => void; onSaved: () => void | Promise<void> }) {
  const saveFn = useServerFn(saveWorker);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fieldsFor(kind).flatMap((s) => s.fields).map((f) => [f.key, worker ? str(worker[f.key]) : f.key === "pay_mode" ? "hourly" : f.key === "dc4_status" ? "non_concerne" : f.key === "country" ? "France" : ""])));
  const [chosen, setChosen] = useState<string[]>(worker?.project_ids ?? []), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true); setError("");
    try { await saveFn({ data: { companyId: company.id, ...(worker ? { id: worker.id } : {}), kind, fields: values, projectIds: chosen } }); await onSaved(); }
    catch (err) { setError(err instanceof Error ? err.message : "Enregistrement impossible"); }
    finally { setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>{worker ? `Fiche · ${worker.display_name}` : kind === "sous_traitant" ? "Nouveau sous-traitant" : "Nouvel extra"}</DialogTitle></DialogHeader>
        <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          {fieldsFor(kind).map((s) => (
            <fieldset key={s.title} className="space-y-3">
              <legend className="mb-1 font-semibold">{s.title}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {s.fields.map((f) => (
                  <div key={f.key} className={f.type === "textarea" ? "sm:col-span-2" : ""}>
                    <Label htmlFor={`w-${f.key}`}>{f.label}{f.required ? " *" : ""}</Label>
                    {f.type === "select" ? (
                      <select id={`w-${f.key}`} className="native-select w-full" value={values[f.key] ?? ""} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}>{f.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                    ) : f.type === "textarea" ? (
                      <textarea id={`w-${f.key}`} className="min-h-20 w-full rounded-md border bg-background p-2 text-sm" maxLength={f.max} value={values[f.key] ?? ""} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
                    ) : (
                      <Input id={`w-${f.key}`} type={f.type === "date" ? "date" : f.type === "number" ? "number" : "text"} step={f.type === "number" ? "0.01" : undefined} min={f.type === "number" ? 0 : undefined} maxLength={f.max} required={f.required} value={values[f.key] ?? ""} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
                    )}
                    {f.hint && <p className="mt-0.5 text-xs text-muted-foreground">{f.hint}</p>}
                  </div>
                ))}
              </div>
            </fieldset>
          ))}
          <fieldset className="space-y-2">
            <legend className="mb-1 font-semibold">Chantiers concernés</legend>
            <p className="text-xs text-muted-foreground">Son espace ne lui permettra de pointer et de photographier que ces chantiers.</p>
            {projects.length === 0 ? <p className="text-sm text-muted-foreground">Aucun chantier créé pour l’instant.</p> : (
              <div className="grid gap-1 sm:grid-cols-2">{projects.map((p) => <label key={p.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={chosen.includes(p.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, p.id] : chosen.filter((x) => x !== p.id))} />{p.name}</label>)}</div>
            )}
          </fieldset>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2"><Button disabled={busy}>Enregistrer la fiche</Button><Button type="button" variant="ghost" onClick={onClose}>Annuler</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const STATE = { absent: ["Pas arrivé", "bg-muted text-muted-foreground"], au_travail: ["Au travail", "bg-green-100 text-green-800"], en_pause: ["En pause", "bg-amber-100 text-amber-800"], parti: ["Parti", "bg-slate-200 text-slate-700"] } as const;

function Tracking({ company }: { company: Company }) {
  const boardFn = useServerFn(getWorkersBoard), validateFn = useServerFn(validateWorkerDay), addFn = useServerFn(addWorkerMissingPunch), photosFn = useServerFn(listSitePhotos), qc = useQueryClient();
  const board = useQuery({ queryKey: ["workers-board", company.id], queryFn: () => boardFn({ data: { companyId: company.id } }), refetchInterval: 20_000, retry: false });
  const photoKey = ["site-photos", company.id, "externes"];
  const photos = useQuery({ queryKey: photoKey, queryFn: () => photosFn({ data: { companyId: company.id, projectId: null, onlyExternal: true } }), retry: false });
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [adding, setAdding] = useState<{ workerId: string; day: string } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["workers-board", company.id] });
  const d = board.data;

  async function validate(workerId: string, day: string) {
    setBusy(true); setMessage("");
    try { const r = await validateFn({ data: { companyId: company.id, workerId, day } }); setMessage(`Journée contrôlée : ${formatDuration(r.minutes)}.`); await refresh(); }
    catch (err) { setMessage(err instanceof Error ? err.message : "Validation impossible"); }
    finally { setBusy(false); }
  }
  async function addPunch(form: HTMLFormElement) {
    if (!adding) return;
    const f = new FormData(form); setBusy(true); setMessage("");
    try {
      await addFn({ data: { companyId: company.id, workerId: adding.workerId, day: adding.day, time: String(f.get("time")), kind: String(f.get("kind")) as PunchKind, projectId: String(f.get("project") || "") || null, note: String(f.get("note")) } });
      setAdding(null); setMessage("Pointage ajouté et tracé avec votre motif."); await refresh();
    } catch (err) { setMessage(err instanceof Error ? err.message : "Ajout impossible"); }
    finally { setBusy(false); }
  }
  const listPunches = (p: Array<{ kind: PunchKind; at: string; source: string }>) => p.map((x) => `${PUNCH_LABELS[x.kind]} ${parisTime(x.at)}${x.source === "dirigeant" ? " (ajouté)" : x.source === "hors_ligne" ? " (hors ligne)" : ""}`).join(" → ");

  return (
    <div className="space-y-6">
      {message && <p role="status" className="text-sm">{message}</p>}
      <Panel title="Aujourd’hui">
        {!d ? <p className="p-4 text-sm text-muted-foreground">Chargement…</p> : d.live.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Aucune fiche active.</p> : (
          <ul className="divide-y px-4">
            {d.live.map((w) => (
              <li key={w.workerId} className="space-y-1 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2"><strong>{w.name} <span className="font-normal text-muted-foreground">· {KIND_LABEL[w.kind as WorkerKind]}</span></strong><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATE[w.state][1]}`}>{STATE[w.state][0]}</span></div>
                <p className="text-muted-foreground">{w.arrivalAt ? <>Arrivée {parisTime(w.arrivalAt)}{w.project ? ` · ${w.project}` : ""} · {formatDuration(w.minutes)} travaillées</> : w.hasAccount ? "Pas encore pointé" : "Pas d’accès"}{w.lastSignInAt && <> · Dernière connexion {new Date(w.lastSignInAt).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</>}</p>
                {w.punches.length > 0 && <p className="text-xs text-muted-foreground">{listPunches(w.punches)}</p>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Journées à contrôler">
        {!d || d.toControl.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Rien à contrôler.</p> : (
          <ul className="divide-y px-4">
            {d.toControl.map((j) => (
              <li key={`${j.workerId}|${j.day}`} className="space-y-2 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2"><span><strong>{j.name}</strong> · {frDay(j.day)}{j.project ? ` · ${j.project}` : ""}</span><span>{formatDuration(j.minutes)}</span></div>
                <p className="text-xs text-muted-foreground">{listPunches(j.punches)}</p>
                {j.anomalies.map((a) => <p key={a} className="text-xs text-amber-700">⚠ {a}</p>)}
                <div className="flex gap-2"><Button size="sm" disabled={busy || !j.complete} onClick={() => validate(j.workerId, j.day)}>Valider la journée</Button><Button size="sm" variant="outline" onClick={() => setAdding({ workerId: j.workerId, day: j.day })}>Ajouter un pointage manquant</Button></div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {adding && (
        <Panel title={`Ajouter un pointage · ${frDay(adding.day)}`}>
          <form className="grid gap-3 p-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void addPunch(e.currentTarget); }}>
            <div><Label htmlFor="x-kind">Type</Label><select id="x-kind" name="kind" className="native-select w-full" defaultValue="depart">{PUNCH_KINDS.map((k) => <option key={k} value={k}>{PUNCH_LABELS[k]}</option>)}</select></div>
            <div><Label htmlFor="x-time">Heure</Label><Input id="x-time" name="time" type="time" required /></div>
            <div><Label htmlFor="x-project">Chantier (pour une arrivée)</Label><select id="x-project" name="project" className="native-select w-full" defaultValue=""><option value="">—</option>{(photos.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
            <div><Label htmlFor="x-note">Motif (obligatoire)</Label><Input id="x-note" name="note" required minLength={3} maxLength={300} /></div>
            <div className="flex gap-2 sm:col-span-2"><Button disabled={busy}>Ajouter</Button><Button type="button" variant="ghost" onClick={() => setAdding(null)}>Annuler</Button></div>
          </form>
        </Panel>
      )}
      <div className="space-y-3">
        <h2 className="font-semibold">Photos envoyées par les sous-traitants et extras</h2>
        {photos.isSuccess && photos.data.photos.length === 0 && <p className="text-sm text-muted-foreground">Aucune photo pour l’instant.</p>}
        <PhotoGrid company={company} photos={photos.data?.photos ?? []} queryKey={photoKey} />
      </div>
    </div>
  );
}

const eur2 = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function Statements({ company }: { company: Company }) {
  const fn = useServerFn(getWorkerStatements), now = new Date(), [period, setPeriod] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`), [err, setErr] = useState("");
  const q = useQuery({ queryKey: ["worker-statements", company.id, period], queryFn: () => fn({ data: { companyId: company.id, period } }), retry: false });
  const input = (w: NonNullable<typeof q.data>["workers"][number]): StatementInput => ({ period, company: q.data?.company || company.name, worker: { name: w.name, kind: w.kind, siret: w.siret, payMode: w.payMode, rateHt: w.rateHt }, days: w.days, daysToControl: w.daysToControl });
  const pdf = async (w: NonNullable<typeof q.data>["workers"][number]) => { setErr(""); try { downloadBlob(await buildStatementPdf(input(w)) as BlobPart, `Decompte_${w.name.replace(/[^A-Za-z0-9]+/g, "_")}_${period}.pdf`, "application/pdf"); } catch { setErr("PDF impossible à générer."); } };
  return <Panel title="Décomptes du mois" subtitle="Heures et jours contrôlés de chaque sous-traitant ou extra, avec le montant HT attendu. Ce n'est pas un bulletin de paie : il se facture lui-même, et sa facture doit correspondre à ce décompte."
    actions={<input type="month" aria-label="Mois" className="h-9 rounded-md border bg-background px-2 text-sm" value={period} onChange={(e) => e.target.value && setPeriod(e.target.value)} />}>
    <div className="space-y-3 p-4 text-sm">
      {err && <p role="alert" className="text-destructive">{err}</p>}
      {q.isPending ? <p role="status">Chargement…</p> : q.error ? <p role="alert">Décomptes indisponibles.</p> : q.data.workers.length === 0 ? <p className="text-muted-foreground">Aucun sous-traitant ni extra actif.</p> : (
        <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="border-b text-left text-muted-foreground"><th className="py-1">Intervenant</th><th>Type</th><th className="text-right">Jours</th><th className="text-right">Heures</th><th>Base</th><th className="text-right">Montant HT attendu</th><th>À vérifier</th><th /></tr></thead><tbody>
          {q.data.workers.map((w) => { const s = computeStatement(input(w)); return <tr key={w.id} className="border-b align-top"><td className="py-1 font-medium">{w.name}</td><td>{KIND_LABEL[w.kind]}</td><td className="text-right">{s.days}</td><td className="text-right">{s.hours}</td><td>{s.basis}</td><td className="text-right font-semibold">{s.rateKnown ? `${eur2(s.amountHt)} €` : "—"}</td><td className="max-w-64 text-warning">{s.warnings.join(" ")}</td><td><Button size="sm" variant="outline" onClick={() => void pdf(w)}>PDF</Button></td></tr>; })}
        </tbody></table></div>)}
    </div>
  </Panel>;
}
