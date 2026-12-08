import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, KeyRound, MessageCircle, Plus, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DataTable, PageHeader, Panel, Status } from "./ui";
import { inviteIntervenant, listIntervenants, listIssues, revokeIntervenant, saveIntervenant, setIssueOwner, TRADES } from "@/lib/hotel-intervenants.functions";
import { ROLE_LABEL, roleOfTrade } from "@/lib/hotel-roles";
import { fdate } from "@/lib/fmt";
import type { Company } from "@/types/btp";

type W = Awaited<ReturnType<typeof listIntervenants>>[number];
const ACCESS = { actif: ["success", "Connecté"], invite: ["warning", "Invitation envoyée"], aucun: ["neutral", "Pas d'accès"] } as const;

/** Intervenants : personnes de l'équipe ou prestataires (ménage, maintenance…) qui se connectent à leur espace. */
export function HotelIntervenants({ company }: { company: Company }) {
  const list = useServerFn(listIntervenants), invite = useServerFn(inviteIntervenant), revoke = useServerFn(revokeIntervenant), qc = useQueryClient();
  const q = useQuery({ queryKey: ["intervenants", company.id], queryFn: () => list({ data: { companyId: company.id } }), retry: false });
  const [editing, setEditing] = useState<W | "new" | null>(null), [link, setLink] = useState<{ name: string; url: string; note: string } | null>(null), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const loginUrl = typeof window === "undefined" ? "" : `${window.location.origin}/mon-espace`;
  const refresh = () => qc.invalidateQueries({ queryKey: ["intervenants", company.id] });
  async function run(f: () => Promise<void>) { setBusy(true); setMsg(""); try { await f(); await refresh(); } catch (e) { setMsg(e instanceof Error ? e.message : "Action impossible"); } finally { setBusy(false); } }
  const give = (w: W) => run(async () => { const r = await invite({ data: { companyId: company.id, workerId: w.id, sendEmail: Boolean(w.email) } }); setLink({ name: w.display_name, url: r.link, note: r.emailed ? `Le lien a aussi été envoyé à ${w.email}.` : r.emailError && w.email ? `Envoi par e-mail impossible (${r.emailError}) : copiez le lien ci-dessous.` : "" }); });
  const whatsapp = (l: { name: string; url: string }) => `https://wa.me/?text=${encodeURIComponent(`Bonjour ${l.name}, voici ton accès à l'espace équipe de ${company.name} (ménages, arrivées, départs) : ${l.url}\nPar la suite, tu te connectes ici : ${loginUrl}`)}`;
  return (
    <>
      <PageHeader pole={company.name} title="Intervenants" description="Ménage, maintenance, jardin, linge, accueil : donnez à chacun sa connexion. Il voit ses interventions, les arrivées et les départs, jamais les prix, les factures ni la comptabilité." actions={<Button onClick={() => setEditing("new")}><Plus />Ajouter un intervenant</Button>} />
      {msg && <p role="alert" className="mb-3 rounded-md border border-destructive/40 p-2 text-sm">{msg}</p>}
      {link && (
        <div role="status" className="mb-4 space-y-2 rounded-md border bg-card p-4 text-sm">
          <p className="font-medium">Accès de {link.name} prêt. Lien valable 7 jours, à usage unique.</p>
          {link.note && <p className="text-muted-foreground">{link.note}</p>}
          <input readOnly aria-label="Lien d'invitation" value={link.url} className="w-full rounded border bg-background p-2 text-xs" onFocus={(e) => e.currentTarget.select()} />
          <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(link.url).then(() => setMsg(""))}><Copy />Copier</Button><Button size="sm" variant="outline" asChild><a href={whatsapp(link)} target="_blank" rel="noopener noreferrer"><MessageCircle />WhatsApp / SMS</a></Button><Button size="sm" variant="ghost" onClick={() => setLink(null)}>Fermer</Button></div>
          <p className="text-xs text-muted-foreground">La personne crée son compte avec ce lien (e-mail et mot de passe), puis se reconnecte ensuite sur « {loginUrl} ».</p>
        </div>
      )}
      <Panel title="Mon équipe d'intervenants" subtitle="Salariés et prestataires indépendants">
        {q.isPending && <p role="status" className="p-4">Chargement…</p>}
        {q.error && <p role="alert" className="p-4">Les intervenants n'ont pas pu être chargés.</p>}
        {q.data && q.data.length === 0 && <p className="p-4 text-sm text-muted-foreground">Aucun intervenant pour l'instant. Ajoutez votre femme de ménage, votre agent de maintenance ou votre jardinier, puis envoyez-leur leur accès.</p>}
        {q.data && q.data.length > 0 && (
          <DataTable<W>
            rows={q.data}
            cols={[
              { key: "n", label: "Nom", render: (w) => <><span className="font-medium">{w.display_name}</span>{w.status !== "actif" && <span className="ml-2 text-xs text-muted-foreground">archivé</span>}<div className="text-xs text-muted-foreground">{w.trade || "—"}{w.phone ? ` · ${w.phone}` : ""}</div><div className="text-xs text-muted-foreground">{ROLE_LABEL[roleOfTrade(w.trade)]}</div></> },
              { key: "a", label: "Connexion", render: (w) => <Status tone={ACCESS[w.access][0]}>{ACCESS[w.access][1]}</Status> },
              { key: "x", label: "", render: (w) => (
                <div className="flex flex-wrap justify-end gap-1">
                  {w.status === "actif" && w.access !== "actif" && <Button size="sm" disabled={busy} onClick={() => void give(w)}><KeyRound />{w.access === "invite" ? "Nouveau lien" : "Donner l'accès"}</Button>}
                  {w.access !== "aucun" && <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(async () => { await revoke({ data: { companyId: company.id, workerId: w.id } }); setLink(null); })}><UserX />Retirer l'accès</Button>}
                  <Button size="sm" variant="ghost" onClick={() => setEditing(w)}>Modifier</Button>
                </div>
              ) },
            ]}
          />
        )}
      </Panel>
      <Issues companyId={company.id} />
      {editing && <Form company={company} worker={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await refresh(); }} />}
    </>
  );
}

function Form({ company, worker, onClose, onSaved }: { company: Company; worker: W | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const save = useServerFn(saveIntervenant), revoke = useServerFn(revokeIntervenant), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setErr(""); const f = new FormData(e.currentTarget);
    try { await save({ data: { companyId: company.id, ...(worker ? { id: worker.id } : {}), name: String(f.get("name")), trade: String(f.get("trade")) as (typeof TRADES)[number], phone: String(f.get("phone") ?? ""), email: String(f.get("email") ?? ""), notes: String(f.get("notes") ?? "") } }); await onSaved(); }
    catch (x) { setErr(x instanceof Error ? x.message : "Fiche non enregistrée"); } finally { setBusy(false); }
  }
  return (
    <div role="dialog" aria-modal="true" aria-label="Fiche intervenant" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <form onSubmit={submit} className="max-h-[90vh] w-full max-w-md space-y-3 overflow-auto rounded-lg border bg-background p-5 shadow-xl">
        <h2 className="text-lg font-semibold">{worker ? "Modifier l'intervenant" : "Nouvel intervenant"}</h2>
        <div><Label htmlFor="iv-name">Nom ou entreprise</Label><Input id="iv-name" name="name" required maxLength={200} defaultValue={worker?.display_name ?? ""} /></div>
        <div><Label htmlFor="iv-trade">Mission</Label><select id="iv-trade" name="trade" className="native-select w-full" defaultValue={worker?.trade || TRADES[0]}>{TRADES.map((t) => <option key={t}>{t}</option>)}</select></div>
        <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="iv-phone">Téléphone</Label><Input id="iv-phone" name="phone" maxLength={40} defaultValue={worker?.phone ?? ""} /></div><div><Label htmlFor="iv-mail">E-mail</Label><Input id="iv-mail" name="email" type="email" maxLength={200} defaultValue={worker?.email ?? ""} /></div></div>
        <div><Label htmlFor="iv-notes">Notes</Label><Textarea id="iv-notes" name="notes" rows={3} maxLength={2000} defaultValue={worker?.notes ?? ""} placeholder="Jours de présence, logements habituels, matériel…" /></div>
        {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        <div className="flex justify-between gap-2">
          {worker && worker.status === "actif" ? <Button type="button" variant="ghost" disabled={busy} onClick={async () => { setBusy(true); try { await revoke({ data: { companyId: company.id, workerId: worker.id, archive: true } }); await onSaved(); } catch (x) { setErr(x instanceof Error ? x.message : "Archivage impossible"); } finally { setBusy(false); } }}>Archiver</Button> : <span />}
          <div className="flex gap-2"><Button type="button" variant="outline" onClick={onClose}>Annuler</Button><Button disabled={busy}>Enregistrer</Button></div>
        </div>
      </form>
    </div>
  );
}

function Issues({ companyId }: { companyId: string }) {
  const list = useServerFn(listIssues), set = useServerFn(setIssueOwner), qc = useQueryClient();
  const q = useQuery({ queryKey: ["hotel-issues", companyId], queryFn: () => list({ data: { companyId } }), retry: false });
  const rows = q.data ?? [];
  return (
    <Panel title="Pannes et problèmes signalés" subtitle="Remontés par vos équipes depuis leur espace" className="mt-6">
      {rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Aucun signalement pour l'instant.</p> : (
        <DataTable<(typeof rows)[number]>
          rows={rows}
          cols={[
            { key: "t", label: "Problème", render: (r) => <><span className="font-medium">{r.title}</span>{r.priority === "Urgent" && <span className="ml-2 text-xs text-destructive">Urgent</span>}<div className="text-xs text-muted-foreground">{r.unit || "—"}{r.reported_by ? ` · par ${r.reported_by}` : ""} · {fdate(r.created_at.slice(0, 10))}</div>{r.details && <div className="text-xs">{r.details}</div>}</> },
            { key: "s", label: "État", render: (r) => <Status tone={r.status === "Résolu" ? "success" : r.status === "En cours" ? "info" : "warning"}>{r.status}</Status> },
            { key: "x", label: "", render: (r) => r.status !== "Résolu" ? <Button size="sm" variant="outline" onClick={async () => { await set({ data: { companyId, id: r.id, status: "Résolu" } }); await qc.invalidateQueries({ queryKey: ["hotel-issues", companyId] }); }}>Marquer résolu</Button> : null },
          ]}
        />
      )}
    </Panel>
  );
}
