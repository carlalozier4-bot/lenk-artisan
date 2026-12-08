import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addMissingPunch, getLiveBoard, listCompanyProjects, validateDay } from "@/lib/punch.functions";
import { PUNCH_KINDS, PUNCH_LABELS, formatDuration, parisTime, type PunchKind } from "@/lib/punch";
import type { Company } from "@/types/btp";
import { PageHeader, Panel } from "./ui";

const STATE = { absent: ["Pas arrivé", "bg-muted text-muted-foreground", "bg-muted-foreground/50"], au_travail: ["Au travail", "bg-green-100 text-green-800", "bg-green-600"], en_pause: ["En pause", "bg-amber-100 text-amber-800", "bg-amber-500"], parti: ["Parti", "bg-slate-200 text-slate-700", "bg-slate-500"] } as const;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
const frDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const frDateTime = (iso: string) => new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Pointages en direct (dirigeant) : qui est au travail, heure de connexion, journées à contrôler. */
export function LivePunches({ company }: { company: Company }) {
  const boardFn = useServerFn(getLiveBoard), validateFn = useServerFn(validateDay), addFn = useServerFn(addMissingPunch), projectsFn = useServerFn(listCompanyProjects), qc = useQueryClient();
  const board = useQuery({ queryKey: ["live-board", company.id], queryFn: () => boardFn({ data: { companyId: company.id } }), refetchInterval: 20_000, retry: false });
  const projects = useQuery({ queryKey: ["company-projects", company.id], queryFn: () => projectsFn({ data: { companyId: company.id } }), retry: false });
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [adding, setAdding] = useState<{ employeeId: string; day: string } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["live-board", company.id] });

  async function validate(employeeId: string, day: string) {
    setBusy(true); setMessage("");
    try { const r = await validateFn({ data: { companyId: company.id, employeeId, day } }); setMessage(`Journée validée : ${formatDuration(r.minutes)} ajoutées à la paie.`); await refresh(); }
    catch (err) { setMessage(err instanceof Error ? err.message : "Validation impossible"); }
    finally { setBusy(false); }
  }
  async function addPunch(form: HTMLFormElement) {
    if (!adding) return;
    const f = new FormData(form); setBusy(true); setMessage("");
    try {
      await addFn({ data: { companyId: company.id, employeeId: adding.employeeId, day: adding.day, time: String(f.get("time")), kind: String(f.get("kind")) as PunchKind, projectId: String(f.get("project") || "") || null, note: String(f.get("note")) } });
      setAdding(null); setMessage("Pointage ajouté et tracé avec votre motif."); await refresh();
    } catch (err) { setMessage(err instanceof Error ? err.message : "Ajout impossible"); }
    finally { setBusy(false); }
  }

  const d = board.data;
  return (
    <div className="space-y-6">
      <PageHeader pole="Équipe" title="Pointages en direct" description="Mise à jour automatique toutes les 20 secondes. Les heures sont enregistrées par le serveur : un salarié ne peut ni les choisir ni les modifier." />
      {board.isError && <p role="alert">Pointages indisponibles.</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      <Panel title="Aujourd’hui" subtitle={d ? `${d.live.filter((e) => e.state === "au_travail").length} au travail sur ${d.live.length}` : ""}>
        {!d ? <p className="px-4 py-6 text-sm text-muted-foreground">Chargement…</p> : d.live.length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground">Aucun salarié. Créez une fiche dans « Salariés ».</p> : (
          <ul className="divide-y">
            {d.live.map((e) => (
              <li key={e.employeeId} className="flex items-start gap-3 px-4 py-3.5 text-sm">
                <span aria-hidden="true" className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">{initials(e.name)}</span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="font-semibold">{e.name}</strong>
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATE[e.state][1]}`}><span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${STATE[e.state][2]}`} />{STATE[e.state][0]}</span>
                  </div>
                  <p className="text-muted-foreground">
                    {e.arrivalAt ? <>Arrivée {parisTime(e.arrivalAt)}{e.project ? ` · ${e.project}` : ""} · {formatDuration(e.minutes)} travaillées</> : e.hasAccount ? "Pas encore pointé" : "Compte non activé"}
                    {e.lastSignInAt && <> · Dernière connexion {frDateTime(e.lastSignInAt)}</>}
                  </p>
                  {e.punches.length > 0 && <p className="text-xs text-muted-foreground">{e.punches.map((p) => `${PUNCH_LABELS[p.kind]} ${parisTime(p.at)}${p.source === "dirigeant" ? " (ajouté)" : p.source === "hors_ligne" ? " (hors ligne)" : ""}`).join(" → ")}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Journées à contrôler">
        {!d ? null : d.toControl.length === 0 ? <p className="px-4 py-6 text-center text-sm text-muted-foreground">Rien à contrôler : toutes les journées sont validées.</p> : (
          <ul className="divide-y">
            {d.toControl.map((j) => (
              <li key={`${j.employeeId}|${j.day}`} className="space-y-2 px-4 py-3.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span><strong>{j.name}</strong> · {frDay(j.day)}{j.project ? ` · ${j.project}` : ""}</span>
                  <span>{formatDuration(j.minutes)}</span>
                </div>
                <p className="text-xs text-muted-foreground">{j.punches.map((p) => `${PUNCH_LABELS[p.kind]} ${parisTime(p.at)}${p.source === "dirigeant" ? " (ajouté)" : p.source === "hors_ligne" ? " (hors ligne)" : ""}`).join(" → ")}</p>
                {j.anomalies.map((a) => <p key={a} className="text-xs text-amber-700">⚠ {a}</p>)}
                <div className="flex gap-2">
                  <Button size="sm" disabled={busy || !j.complete} onClick={() => validate(j.employeeId, j.day)}>Valider la journée</Button>
                  <Button size="sm" variant="outline" onClick={() => setAdding({ employeeId: j.employeeId, day: j.day })}>Ajouter un pointage manquant</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {adding && (
        <Panel title={`Ajouter un pointage · ${frDay(adding.day)}`}>
          <form className="grid gap-3 p-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void addPunch(e.currentTarget); }}>
            <div><Label htmlFor="m-kind">Type</Label><select id="m-kind" name="kind" className="native-select w-full" defaultValue="depart">{PUNCH_KINDS.map((k) => <option key={k} value={k}>{PUNCH_LABELS[k]}</option>)}</select></div>
            <div><Label htmlFor="m-time">Heure</Label><Input id="m-time" name="time" type="time" required /></div>
            <div><Label htmlFor="m-project">Chantier (pour une arrivée)</Label><select id="m-project" name="project" className="native-select w-full" defaultValue=""><option value="">—</option>{(projects.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
            <div><Label htmlFor="m-note">Motif (obligatoire)</Label><Input id="m-note" name="note" required minLength={3} maxLength={300} placeholder="Ex. oubli de pointer le départ, confirmé par le salarié" /></div>
            <div className="flex gap-2 sm:col-span-2"><Button disabled={busy}>Ajouter</Button><Button type="button" variant="ghost" onClick={() => setAdding(null)}>Annuler</Button></div>
          </form>
          <p className="px-4 pb-4 text-xs text-muted-foreground">Le pointage d’origine n’est jamais modifié : l’ajout est tracé avec votre nom et votre motif.</p>
        </Panel>
      )}
    </div>
  );
}
