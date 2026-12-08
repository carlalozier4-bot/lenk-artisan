import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/components/app/SessionProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getMyWorkspace } from "@/lib/team.functions";
import { getMyDay, punch } from "@/lib/punch.functions";
import { PendingClients, ProposeClient } from "@/components/app/ClientProposals";
import { CapturePhoto } from "@/components/app/SitePhotos";
import { DeclareWaste } from "@/components/app/DeclareWaste";
import { PendingQuotes, ProposeQuote } from "@/components/app/QuoteProposals";
import { PUNCH_KINDS, PUNCH_LABELS, formatDuration, parisTime, workedMinutes, type PunchKind } from "@/lib/punch";
import { isNetworkError, loadQueue, loadRejected, pendingState, saveQueue, saveRejected, withPending, type QueuedPunch, type RejectedPunch } from "@/lib/punch-queue";
import { pageHead } from "@/lib/page-head";
import { InstallApp } from "@/components/app/InstallApp";
import { ChangePassword } from "@/components/app/ChangePassword";
import { VoiceClient } from "@/components/app/VoiceClient";
import { VoiceReport } from "@/components/app/VoiceReport";
import { VoiceQuote } from "@/components/app/VoiceQuote";
import { TeamVoiceCredits } from "@/components/app/TeamVoiceCredits";
import { ReportsReview } from "@/components/app/ReportsReview";
import { getMyPlanning, getMySafety, signMySafetyItem } from "@/lib/employee-space.functions";
import { MyCalendar } from "@/components/app/MyCalendar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HotelStaffSpace } from "@/components/app/HotelStaffSpace";

export const Route = createFileRoute("/mon-espace")({
  validateSearch: (s: Record<string, unknown>): { profil?: "sous-traitant" } => (s["profil"] === "sous-traitant" ? { profil: "sous-traitant" } : {}),
  head: () => ({ ...pageHead("Mon espace", "Espace équipe de votre établissement."), meta: [...pageHead("Mon espace", "Espace équipe de votre établissement.").meta, { name: "robots", content: "noindex" }, { name: "theme-color", content: "#1f3d36" }], links: [{ rel: "manifest", href: "/manifest-equipe.webmanifest" }] }),
  component: MonEspace,
});

const frDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const STATE_LABEL = { absent: "Pas encore arrivé", au_travail: "Au travail", en_pause: "En pause", parti: "Journée terminée" } as const;

function MonEspace() {
  const { profil } = Route.useSearch();
  const { session, ready } = useSession(), navigate = useNavigate(), qc = useQueryClient();
  const workspaceFn = useServerFn(getMyWorkspace), dayFn = useServerFn(getMyDay), punchFn = useServerFn(punch);
  const ws = useQuery({ queryKey: ["my-workspace"], queryFn: () => workspaceFn(), enabled: Boolean(session), retry: false });
  const day = useQuery({ queryKey: ["my-day"], queryFn: () => dayFn(), enabled: Boolean(ws.data?.permissions.includes("timesheets")), retry: false, refetchInterval: 30_000 });
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [project, setProject] = useState("");
  const userId = session?.user.id ?? "";
  const [queue, setQueue] = useState<QueuedPunch[]>([]), [rejected, setRejected] = useState<RejectedPunch[]>([]), [online, setOnline] = useState(true);
  const flushing = useRef(false), punchRef = useRef(punchFn);
  punchRef.current = punchFn;
  useEffect(() => { if (userId) { setQueue(loadQueue(userId)); setRejected(loadRejected(userId)); } }, [userId]);
  useEffect(() => {
    setOnline(navigator.onLine);
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener("online", up); window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);

  /** Envoie les pointages en attente, dans l'ordre. Un refus du serveur n'est pas perdu : il est signalé à l'utilisateur. */
  const flush = useCallback(async () => {
    if (!userId || flushing.current) return;
    flushing.current = true;
    try {
      let q = loadQueue(userId), sent = 0;
      while (q.length > 0) {
        const item = q[0]!;
        try {
          await punchRef.current({ data: { kind: item.kind, projectId: item.projectId, clientId: item.id, clientAt: item.at } });
          sent++;
        } catch (err) {
          if (isNetworkError(err)) break;
          const rej = [...loadRejected(userId), { ...item, reason: err instanceof Error ? err.message : "Pointage refusé" }];
          saveRejected(userId, rej); setRejected(rej);
        }
        q = q.slice(1); saveQueue(userId, q); setQueue(q);
      }
      if (sent > 0) { await qc.invalidateQueries({ queryKey: ["my-day"] }); setMessage(`${sent} pointage${sent > 1 ? "s" : ""} envoyé${sent > 1 ? "s" : ""} au retour du réseau.`); }
    } finally { flushing.current = false; }
  }, [userId, qc]);
  useEffect(() => {
    if (!userId) return;
    void flush();
    const t = window.setInterval(() => { if (navigator.onLine) void flush(); }, 20_000);
    window.addEventListener("online", flush);
    return () => { window.clearInterval(t); window.removeEventListener("online", flush); };
  }, [userId, flush]);

  async function signOut() { await qc.cancelQueries(); qc.clear(); await supabase.auth.signOut(); await navigate({ to: "/auth", replace: true }); }
  async function press(kind: PunchKind) {
    setBusy(true); setMessage("");
    const projectId = kind === "arrivee" ? project || null : null;
    const keep = () => {
      const q = [...loadQueue(userId), { id: crypto.randomUUID(), kind, projectId, at: new Date().toISOString() }];
      saveQueue(userId, q); setQueue(q);
      setMessage(`${PUNCH_LABELS[kind]} enregistrée sur votre téléphone (${parisTime(new Date())}). Elle sera envoyée dès que le réseau revient.`);
    };
    try {
      // Pointages déjà en attente : on garde l'ordre en passant par la file.
      if (!navigator.onLine || loadQueue(userId).length > 0) { keep(); if (navigator.onLine) void flush(); return; }
      const r = await punchFn({ data: { kind, projectId } });
      await qc.invalidateQueries({ queryKey: ["my-day"] });
      setMessage(`${PUNCH_LABELS[kind]} enregistrée à ${parisTime(r.at)}.`);
    } catch (err) {
      if (isNetworkError(err)) keep();
      else setMessage(err instanceof Error ? err.message : "Pointage impossible");
    }
    finally { setBusy(false); }
  }

  if (ready && !session) return <EmployeeLogin profil={profil} />;
  if (!ready || ws.isPending) return <p role="status" className="p-6">Chargement…</p>;
  const w = ws.data, d = day.data;
  const pendingIds = new Set(queue.map((q) => q.id));
  const merged = d ? withPending(d.today.punches, queue, d.today.day) : [];
  const live = d ? { ...pendingState(d.today.punches, queue, d.today.day), minutes: workedMinutes(merged, new Date()).minutes } : null;

  return (
    <div className="public-site min-h-screen">
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-8">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">{w?.companyName}</p>
            <h1 className="text-2xl font-semibold">{w ? `Bonjour ${w.employeeName || ""}`.trim() : "Mon espace"}</h1>
            <InstallApp label="Installer l’application LENK Équipe" />
            <ChangePassword />
          </div>
          <Button size="icon" variant="ghost" aria-label="Se déconnecter" title="Se déconnecter" onClick={signOut}><LogOut /></Button>
        </div>
        {!w && <p role="alert">Ce compte n’est rattaché à aucune équipe. Utilisez le lien d’invitation envoyé par votre responsable.</p>}
        {w && !w.linked && <p role="alert">Votre fiche salarié n’est pas encore liée à ce compte. Prévenez votre responsable.</p>}
        {w?.linked && (() => {
          const perms = w.permissions, canDay = perms.includes("timesheets"), canSite = perms.includes("site_logs"), staff = !w.external;
          const canReview = perms.includes("validator") || perms.includes("final_validator"), canImmo = perms.includes("immo_collab"), first = canImmo ? "immo" : canDay ? "journee" : staff ? "securite" : "immo";
          return (
            <Tabs defaultValue={first} className="space-y-4">
              <TabsList className="flex h-auto w-full flex-wrap justify-start">
                {canImmo && <TabsTrigger value="immo">Ménages & accueil</TabsTrigger>}
                
                {canDay && <TabsTrigger value="journee">Ma journée</TabsTrigger>}
                {canReview && <TabsTrigger value="reports">Comptes rendus</TabsTrigger>}
                {staff && !canImmo && <TabsTrigger value="securite">Remises & émargements</TabsTrigger>}
              </TabsList>
              {canDay && <TabsContent value="journee" className="space-y-5">
                <>
            <section className="space-y-3 rounded-lg border bg-card p-4">
              <div className="flex items-baseline justify-between"><h2 className="font-semibold">Ma journée</h2><span className="text-sm text-muted-foreground">{live ? STATE_LABEL[live.state] : "…"}</span></div>
              {!online && <p role="status" className="rounded-md bg-amber-50 p-2 text-sm text-amber-900">Pas de réseau : vous pouvez quand même pointer. Vos pointages restent sur ce téléphone et partent dès que le réseau revient. Gardez cette page ouverte.</p>}
              {merged.length > 0 && (
                <ul className="space-y-1 text-sm">{merged.map((p, i) => {
                  const wait = queue.some((q) => q.at === p.at && q.kind === p.kind && pendingIds.has(q.id));
                  return <li key={i} className="flex justify-between"><span>{PUNCH_LABELS[p.kind]}{wait && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">en attente d’envoi</span>}</span><strong>{parisTime(p.at)}</strong></li>;
                })}</ul>
              )}
              {live && <p className="text-sm">Temps travaillé : <strong>{formatDuration(live.minutes)}</strong></p>}
              {queue.length > 0 && <p role="status" className="text-sm text-amber-900">{queue.length} pointage{queue.length > 1 ? "s" : ""} pas encore envoyé{queue.length > 1 ? "s" : ""}.{online && <> <button type="button" className="underline" onClick={() => void flush()}>Envoyer maintenant</button></>}</p>}
              {rejected.length > 0 && (
                <div role="alert" className="space-y-1 rounded-md border border-destructive/40 p-2 text-sm">
                  <p className="font-medium">Pointages refusés par le serveur (prévenez votre responsable) :</p>
                  <ul>{rejected.map((r) => <li key={r.id}>{PUNCH_LABELS[r.kind]} du {frDate(r.at.slice(0, 10))} à {parisTime(r.at)} : {r.reason}</li>)}</ul>
                  <button type="button" className="underline" onClick={() => { saveRejected(userId, []); setRejected([]); }}>J’ai noté, effacer</button>
                </div>
              )}
              {live?.allowed.includes("arrivee") && w.projects.length > 0 && (
                <div><Label htmlFor="p-project">Dossier du jour (facultatif)</Label>
                  <select id="p-project" className="native-select w-full" value={project} onChange={(e) => setProject(e.target.value)}>
                    <option value="">Aucun dossier en particulier</option>
                    {w.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select></div>
              )}
              <div className="grid grid-cols-2 gap-2">
                {PUNCH_KINDS.map((k) => (
                  <Button key={k} size="lg" variant={k === "depart" ? "outline" : "default"} disabled={busy || !live?.allowed.includes(k) || false} onClick={() => press(k)}>{PUNCH_LABELS[k]}</Button>
                ))}
              </div>
              {message && <p role="status" className="text-sm">{message}</p>}
              <p className="text-xs text-muted-foreground">L’heure est enregistrée automatiquement et ne peut plus être modifiée. En cas d’oubli, prévenez votre responsable.</p>
            </section>
            <section className="rounded-lg border bg-card p-4">
              <h2 className="mb-2 font-semibold">Mes derniers jours</h2>
              {!d || d.days.length === 0 ? <p className="text-sm text-muted-foreground">Aucun jour pointé pour l’instant.</p> : (
                <ul className="divide-y text-sm">{d.days.map((r) => (
                  <li key={r.day} className="flex items-center justify-between gap-3 py-2">
                    <span><strong>{frDate(r.day)}</strong>{!r.complete && <span className="block text-xs text-amber-700">Pointage incomplet : prévenez votre responsable</span>}</span>
                    <span className="text-right">{formatDuration(r.minutes)}<span className="block text-xs text-muted-foreground">{r.controlled ? "Contrôlé" : "En attente de contrôle"}</span></span>
                  </li>))}</ul>
              )}
            </section>
          </>
              </TabsContent>}
              {canImmo && <TabsContent value="immo"><HotelStaffSpace /></TabsContent>}
              
              {canReview && <TabsContent value="reports"><ReportsReview /></TabsContent>}
              {staff && <TabsContent value="securite"><MySafety /></TabsContent>}
            </Tabs>
          );
        })()}
      </main>
    </div>
  );
}

/** Connexion d'un salarié déjà invité : e-mail et mot de passe, sans rien d'« entreprise ». */
function EmployeeLogin({ profil }: { profil?: "sous-traitant" | undefined }) {
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [reset, setReset] = useState(false), [email, setEmail] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMessage("");
    try {
      if (reset) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth/reset` });
        if (error) throw error;
        setMessage("Si ce compte existe, un lien de réinitialisation vient d’être envoyé par e-mail.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password: String(new FormData(e.currentTarget).get("password")) });
        if (error) throw error;
      }
    } catch (err) { setMessage(err instanceof Error ? err.message : "Connexion indisponible"); }
    finally { setBusy(false); }
  }
  return (
    <div className="public-site flex min-h-screen flex-col items-center justify-center gap-5 p-6">
      <h1 className="text-2xl font-semibold">Mon espace équipe</h1><p className="max-w-sm text-center text-sm text-muted-foreground">Accueil, ménage, maintenance : vos interventions, les arrivées et les départs.</p>
      <form onSubmit={submit} className="w-full max-w-sm space-y-3">
        <div><Label htmlFor="emp-email">E-mail</Label><Input id="emp-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        {!reset && <div><Label htmlFor="emp-password">Mot de passe</Label><Input id="emp-password" name="password" type="password" autoComplete="current-password" required /></div>}
        <Button className="w-full" disabled={busy}>{reset ? "Recevoir un lien de réinitialisation" : "Me connecter"}</Button>
        <Button type="button" variant="ghost" className="w-full" onClick={() => { setReset(!reset); setMessage(""); }}>{reset ? "Retour à la connexion" : "Mot de passe oublié"}</Button>
      </form>
      {message && <p role="status" className="max-w-sm text-center text-sm">{message}</p>}
      <p className="max-w-sm text-center text-xs text-muted-foreground">Pas encore de compte ? Utilisez le lien d’invitation envoyé par votre établissement.</p>
    </div>
  );
}

const frShort = (iso: string | null | undefined) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR") : "");

/** Équipements et habilitations remis au salarié : il confirme lui-même la remise ou l'information (émargement). */
function MyPlanning() {
  const listFn = useServerFn(getMyPlanning), q = useQuery({ queryKey: ["my-planning"], queryFn: () => listFn(), retry: false });
  if (q.isPending) return <p role="status" className="text-sm text-muted-foreground">Chargement…</p>;
  if (q.error) return <p role="alert" className="text-sm text-destructive">Planning indisponible pour le moment.</p>;
  return <MyCalendar items={q.data ?? []} />;
}

function MySafety() {
  const qc = useQueryClient(), listFn = useServerFn(getMySafety), signFn = useServerFn(signMySafetyItem);
  const q = useQuery({ queryKey: ["my-safety"], queryFn: () => listFn(), retry: false });
  const [ok, setOk] = useState<Record<string, boolean>>({}), [msg, setMsg] = useState(""), [busy, setBusy] = useState("");
  const items = q.data ?? [];
  if (!q.data) return null;
  if (items.length === 0) return <p className="text-sm text-muted-foreground">Aucun équipement ni habilitation à signer pour le moment.</p>;
  async function sign(id: string) {
    setBusy(id); setMsg("");
    try { await signFn({ data: { id, confirm: true } }); await qc.invalidateQueries({ queryKey: ["my-safety"] }); setMsg("Signature enregistrée."); }
    catch (err) { setMsg(err instanceof Error ? err.message : "Signature impossible"); }
    finally { setBusy(""); }
  }
  const todo = items.filter((i) => !i.signed_on).length;
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4" aria-label="Ma sécurité">
      <div className="flex items-baseline justify-between"><h2 className="font-semibold">Ma sécurité</h2><span className="text-sm text-muted-foreground">{todo ? `${todo} à signer` : "Tout est signé"}</span></div>
      <ul className="divide-y text-sm">
        {items.map((i) => (
          <li key={i.id} className="space-y-2 py-3">
            <div>
              {i.epi_name && <p><strong>{i.epi_name}</strong>{i.ce_standard ? <span className="text-muted-foreground"> · norme {i.ce_standard}</span> : null}{i.epi_assigned_on ? <span className="text-muted-foreground"> · remis le {frShort(i.epi_assigned_on)}</span> : null}</p>}
              {i.habilitation_title && <p><strong>{i.habilitation_title}</strong>{i.habilitation_expires_on ? <span className="text-muted-foreground"> · valable jusqu’au {frShort(i.habilitation_expires_on)}</span> : null}</p>}
              {i.epi_next_check_on && <p className="text-xs text-muted-foreground">Prochaine vérification de l’équipement : {frShort(i.epi_next_check_on)}</p>}
            </div>
            {i.signed_on ? <p className="text-xs text-green-700">Signé le {frShort(i.signed_on)}{i.signed_via === "papier" ? " (feuille papier)" : ""}</p> : (
              <div className="space-y-2">
                <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={Boolean(ok[i.id])} onChange={(e) => setOk((o) => ({ ...o, [i.id]: e.target.checked }))} />Je confirme avoir reçu {i.epi_name ? "cet équipement" : "cette habilitation"} et avoir été informé de son utilisation en sécurité.</label>
                <Button size="sm" disabled={!ok[i.id] || busy === i.id} onClick={() => void sign(i.id)}>Signer</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {msg && <p role="status" className="text-sm">{msg}</p>}
      <p className="text-xs text-muted-foreground">Votre signature est enregistrée avec la date et l’heure du serveur. Elle est retirée automatiquement si votre responsable modifie la ligne ensuite : vous devrez la signer à nouveau.</p>
    </section>
  );
}
