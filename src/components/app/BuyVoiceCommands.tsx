import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, ChevronUp, Search, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { distributeVoice, getAutoRecharge, listVoiceBuyers, saveAutoRecharge, startVoiceCheckout, type VoiceBuyer } from "@/lib/voice-credits.functions";
import { VOICE_COMMAND_KEYS, VOICE_PACKS, VOICE_PACK_KEYS, cartAmount, defaultAutoRecharge, filterBuyers, type AutoRecharge, type VoiceCartLine, type VoiceCommand, type VoicePackKey } from "@/lib/voice";

const eurC = (cents: number) => `${(cents / 100).toLocaleString("fr-FR", { minimumFractionDigits: cents % 100 ? 2 : 0 })} €`;
const SHORT: Record<VoiceCommand, string> = { client: "Nouveau client", report: "Compte rendu", quote: "Devis" };
type Choice = "" | VoicePackKey;
const keyOf = (userId: string | null, c: VoiceCommand) => `${userId ?? "owner"}|${c}`;
const FOLD_AT = 5;

type Pick = { choice: Record<string, Choice>; set: (u: string | null, c: VoiceCommand, v: Choice) => void; setAll: (u: string | null, v: Choice) => void };

function BuyerCard({ b, pick }: { b: VoiceBuyer; pick: Pick }) {
  const opts = VOICE_PACK_KEYS.map((k) => <option key={k} value={k}>{VOICE_PACKS[k].credits} commandes · {eurC(VOICE_PACKS[k].amount)}</option>);
  return (
    <fieldset className="rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">{b.name}{b.post && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal">{b.post}</span>}</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {VOICE_COMMAND_KEYS.map((c) => (
          <label key={c} className="block text-xs">
            <span className="mb-1 block font-medium">{SHORT[c]} <span className="font-normal text-muted-foreground">(en réserve : {b.credits[c]})</span></span>
            <select aria-label={`${SHORT[c]} pour ${b.name}`} className="native-select w-full" value={pick.choice[keyOf(b.userId, c)] ?? ""} onChange={(e) => pick.set(b.userId, c, e.target.value as Choice)}>
              <option value="">Aucune</option>{opts}
            </select>
          </label>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>Même pack pour les 3 commandes :</span>
        <select aria-label={`Même pack pour ${b.name}`} className="native-select" value="" onChange={(e) => pick.setAll(b.userId, e.target.value as Choice)}><option value="">Choisir…</option>{opts}</select>
        <button type="button" className="underline" onClick={() => pick.setAll(b.userId, "")}>Tout retirer</button>
      </div>
    </fieldset>
  );
}

/** Une section : titre, barre de recherche toujours visible (nom ou poste), 5 cartes puis « Déplier ». */
function Section({ title, hint, list, searchLabel, render }: { title: string; hint?: string; list: VoiceBuyer[]; searchLabel?: string; render: (b: VoiceBuyer) => React.ReactNode }) {
  const [q, setQ] = useState(""), [open, setOpen] = useState(false);
  const found = filterBuyers(list, q);
  const shown = open || q.trim() ? found : found.slice(0, FOLD_AT);
  return (
    <section className="space-y-3" aria-label={title}>
      <h3 className="text-sm font-semibold">{title} <span className="font-normal text-muted-foreground">({list.length})</span></h3>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {searchLabel && (
        <div className="relative"><Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <input type="search" aria-label={searchLabel} placeholder={searchLabel} className="native-select w-full pl-8" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      )}
      {list.length === 0 && <p className="text-xs text-muted-foreground">Personne pour l’instant : ils apparaissent ici dès qu’ils ont un compte LENK OS.</p>}
      {list.length > 0 && found.length === 0 && <p className="text-xs text-muted-foreground">Aucun résultat pour « {q} ».</p>}
      {shown.map((b) => <div key={b.userId ?? "owner"}>{render(b)}</div>)}
      {!q.trim() && found.length > FOLD_AT && (
        <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}{open ? "Replier" : `Déplier (${found.length - FOLD_AT} autre${found.length - FOLD_AT > 1 ? "s" : ""})`}
        </button>
      )}
    </section>
  );
}

/** Distribution de crédits : le dirigeant envoie des commandes de sa réserve à qui il veut, sans nouveau paiement. */
function DistributePanel({ buyers, onDone }: { buyers: VoiceBuyer[]; onDone: () => void }) {
  const distFn = useServerFn(distributeVoice), qc = useQueryClient();
  const [qty, setQty] = useState<Record<string, string>>({}), [msg, setMsg] = useState("");
  const reserve = buyers.find((b) => b.role === "dirigeant")?.credits ?? { client: 0, report: 0, quote: 0 };
  const key = (u: string | null, c: VoiceCommand) => `${u}|${c}`;
  const lines = buyers.flatMap((b) => b.userId ? VOICE_COMMAND_KEYS.filter((c) => b.allowed.includes(c)).map((c) => ({ userId: b.userId as string, command: c, qty: Math.floor(Number(qty[key(b.userId, c)] ?? 0)) })).filter((l) => l.qty > 0) : []);
  const totals = VOICE_COMMAND_KEYS.map((c) => ({ command: c, total: lines.filter((l) => l.command === c).reduce((s, l) => s + l.qty, 0), left: reserve[c] }));
  const over = totals.find((t) => t.total > t.left);
  const send = useMutation({
    mutationFn: () => distFn({ data: { lines } }),
    onSuccess: () => { setQty({}); setMsg("Commandes distribuées."); void qc.invalidateQueries({ queryKey: ["voice-buyers"] }); void qc.invalidateQueries({ queryKey: ["voice-status"] }); onDone(); },
    onError: (e) => setMsg(e instanceof Error ? e.message : "Distribution impossible."),
  });
  const card = (b: VoiceBuyer) => (
    <fieldset className="rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">{b.name}{b.post && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal">{b.post}</span>}</legend>
      <div className={`grid gap-3 ${b.allowed.length > 1 ? "sm:grid-cols-3" : "sm:grid-cols-1"}`}>
        {b.allowed.map((c) => (
          <label key={c} className="block text-xs"><span className="mb-1 block font-medium">{SHORT[c]} <span className="font-normal text-muted-foreground">(il en a : {b.credits[c]})</span></span>
            <input aria-label={`${SHORT[c]} à donner à ${b.name}`} inputMode="numeric" placeholder="0" className="native-select w-full" value={qty[key(b.userId, c)] ?? ""} onChange={(e) => setQty((s) => ({ ...s, [key(b.userId, c)]: e.target.value.replace(/\D/g, "") }))} /></label>
        ))}
      </div>
    </fieldset>
  );
  return (
    <div className="space-y-6">
      <p className="text-xs text-muted-foreground">Vous envoyez des commandes de la réserve de l’entreprise à qui vous voulez, sans nouveau paiement. Réserve actuelle : {VOICE_COMMAND_KEYS.map((c) => `${SHORT[c]} ${reserve[c]}`).join(" · ")}.</p>
      <Section title="Salariés" list={buyers.filter((b) => b.role === "salarié")} searchLabel="Rechercher un salarié par nom ou poste" render={card} />
      {over && <p role="alert" className="text-sm text-destructive">La réserve ne suffit pas pour « {SHORT[over.command]} » : {over.total} demandée(s), {over.left} disponible(s). Achetez-en d’abord dans l’onglet « Acheter des commandes vocales ».</p>}
      {msg && <p role="status" className="text-sm">{msg}</p>}
      <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t bg-background pt-3">
        <span className="text-sm" aria-live="polite">{lines.length === 0 ? "Aucune distribution choisie" : totals.filter((t) => t.total > 0).map((t) => `${SHORT[t.command]} : ${t.total}`).join(" · ")}</span>
        <Button disabled={lines.length === 0 || Boolean(over) || send.isPending} onClick={() => send.mutate()}>{send.isPending ? "Envoi…" : "Distribuer ces commandes"}</Button>
      </div>
    </div>
  );
}

/** Rachat automatique : le dirigeant fixe un seuil, un pack, les commandes concernées et un plafond mensuel ; il peut le couper à tout moment. */
function AutoRechargePanel() {
  const getFn = useServerFn(getAutoRecharge), saveFn = useServerFn(saveAutoRecharge), qc = useQueryClient();
  const q = useQuery({ queryKey: ["voice-autorecharge"], queryFn: () => getFn(), retry: false });
  const [s, setS] = useState<AutoRecharge>(defaultAutoRecharge()), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  useEffect(() => { if (q.data) setS(q.data.settings); }, [q.data]);
  if (!q.data) return null;
  const cmd = (c: VoiceCommand, on: boolean) => setS((x) => ({ ...x, commands: on ? [...new Set([...x.commands, c])] : x.commands.filter((k) => k !== c) }));
  async function save(next: AutoRecharge) {
    setBusy(true); setMsg("");
    try { await saveFn({ data: next }); await qc.invalidateQueries({ queryKey: ["voice-autorecharge"] }); setMsg(next.enabled ? "Rachat automatique activé." : "Rachat automatique coupé."); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Enregistrement impossible."); } finally { setBusy(false); }
  }
  const pack = VOICE_PACKS[s.pack];
  return (
    <section className="space-y-3 rounded-lg border border-amber-300 bg-amber-50/60 p-3 dark:bg-amber-950/10" aria-label="Rachat automatique">
      <h3 className="text-sm font-semibold">Rachat automatique {q.data.settings.enabled ? <span className="ml-1 rounded-full bg-green-600 px-2 py-0.5 text-[11px] font-normal text-white">Actif</span> : <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal">Désactivé</span>}</h3>
      <p className="text-xs text-muted-foreground">Quand le solde d’une personne (ou de la réserve) passe sous le seuil, un pack est racheté tout seul sur votre carte, pour que personne ne soit bloqué en plein chantier.</p>
      {q.data.lastError && <p role="alert" className="text-sm text-destructive">Rachat mis en pause : {q.data.lastError}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-xs"><span className="mb-1 block font-medium">Racheter quand il reste moins de</span>
          <select aria-label="Seuil de rachat" className="native-select w-full" value={s.threshold} onChange={(e) => setS({ ...s, threshold: Number(e.target.value) })}>{[1, 2, 3, 5, 10, 20, 50].map((n) => <option key={n} value={n}>{n} commande{n > 1 ? "s" : ""}</option>)}</select></label>
        <label className="block text-xs"><span className="mb-1 block font-medium">Pack racheté</span>
          <select aria-label="Pack racheté" className="native-select w-full" value={s.pack} onChange={(e) => setS({ ...s, pack: e.target.value as VoicePackKey })}>{VOICE_PACK_KEYS.map((k) => <option key={k} value={k}>{VOICE_PACKS[k].credits} commandes · {eurC(VOICE_PACKS[k].amount)}</option>)}</select></label>
        <label className="block text-xs"><span className="mb-1 block font-medium">Plafond par mois</span>
          <select aria-label="Plafond mensuel" className="native-select w-full" value={s.monthlyCapCents} onChange={(e) => setS({ ...s, monthlyCapCents: Number(e.target.value) })}>{[2000, 5000, 10000, 20000, 50000, 100000].map((n) => <option key={n} value={n}>{eurC(n)}</option>)}</select></label>
      </div>
      <fieldset className="text-xs"><legend className="mb-1 font-medium">Commandes concernées</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">{VOICE_COMMAND_KEYS.map((c) => <label key={c} className="flex items-center gap-1.5"><input type="checkbox" checked={s.commands.includes(c)} onChange={(e) => cmd(c, e.target.checked)} />{SHORT[c]}</label>)}</div></fieldset>
      <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={s.consent} onChange={(e) => setS({ ...s, consent: e.target.checked })} />
        <span>J’autorise LENK OS à prélever automatiquement {eurC(pack.amount)} (pack de {pack.credits} commandes) sur ma carte enregistrée chez Stripe à chaque déclenchement, dans la limite de {eurC(s.monthlyCapCents)} par mois. Je peux couper cette option à tout moment. La carte est enregistrée lors de mon prochain achat de commandes.</span></label>
      <p className="text-xs text-muted-foreground">Déjà prélevé automatiquement ce mois-ci : <strong>{eurC(q.data.spentCents)}</strong>.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy || s.commands.length === 0 || !s.consent} onClick={() => void save({ ...s, enabled: true })}>{q.data.settings.enabled ? "Enregistrer les réglages" : "Activer le rachat automatique"}</Button>
        {q.data.settings.enabled && <Button size="sm" variant="outline" disabled={busy} onClick={() => void save({ ...s, enabled: false })}>Couper</Button>}
      </div>
      {msg && <p role="status" className="text-xs">{msg}</p>}
    </section>
  );
}

/** « Acheter plus de commandes » : le dirigeant choisit qui reçoit des commandes vocales, et lesquelles, puis règle tout en un seul paiement. */
export function BuyVoiceCommands({ companyId }: { companyId?: string }) {
  const buyersFn = useServerFn(listVoiceBuyers), checkoutFn = useServerFn(startVoiceCheckout);
  const q = useQuery({ queryKey: ["voice-buyers", companyId ?? "me"], queryFn: () => buyersFn({ data: companyId ? { companyId } : {} }), retry: false });
  const [open, setOpen] = useState(false), [choice, setChoice] = useState<Record<string, Choice>>({}), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const buyers = q.data?.buyers ?? [];
  const lines = useMemo<VoiceCartLine[]>(() => {
    const out: VoiceCartLine[] = [];
    for (const b of buyers.filter((x) => x.role === "dirigeant")) for (const c of VOICE_COMMAND_KEYS) { const p = choice[keyOf(b.userId, c)]; if (p) out.push({ userId: b.userId, command: c, pack: p, qty: 1 }); }
    return out;
  }, [buyers, choice]);
  const total = cartAmount(lines);
  if (q.isPending) return null;
  if (q.data && !q.data.owner) return <p className="text-xs text-muted-foreground">Plus de commandes ? Demandez à votre dirigeant de vous en donner.</p>;
  if (!q.data) return null;
  const pick: Pick = {
    choice,
    set: (u, c, v) => setChoice((s) => ({ ...s, [keyOf(u, c)]: v })),
    setAll: (u, v) => setChoice((s) => { const n = { ...s }; for (const c of VOICE_COMMAND_KEYS) n[keyOf(u, c)] = v; return n; }),
  };
  const ownerCard = buyers.find((b) => b.role === "dirigeant");
  async function pay() {
    setBusy(true); setError("");
    try { const r = await checkoutFn({ data: { lines } }); if (r.url) window.location.assign(r.url); else setBusy(false); }
    catch (e) { setError(e instanceof Error ? e.message : "Paiement indisponible."); setBusy(false); }
  }
  return (
    <>
      <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline" onClick={() => setOpen(true)}><ShoppingCart className="h-3.5 w-3.5" />Acheter plus de commandes</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Commandes vocales</DialogTitle>
            <DialogDescription>Vous achetez des commandes pour la réserve de l’entreprise, puis vous les distribuez à qui vous voulez. Les commandes n’expirent pas : ce qui n’est pas utilisé ce mois-ci se reporte sur les mois suivants, en plus des commandes offertes à l’inscription. Même prix pour le nouveau client, le compte rendu et le devis.</DialogDescription>
          </DialogHeader>
          <Tabs defaultValue="acheter">
            <TabsList className="mb-4 h-auto flex-wrap"><TabsTrigger value="acheter">Acheter des commandes vocales</TabsTrigger><TabsTrigger value="distribuer">Distribution de crédits</TabsTrigger></TabsList>
            <TabsContent value="acheter" className="space-y-6">
              <div className="flex flex-wrap gap-2 text-xs">{VOICE_PACK_KEYS.map((k) => <span key={k} className="rounded-full border px-2.5 py-1">{VOICE_PACKS[k].credits} commandes · <strong>{eurC(VOICE_PACKS[k].amount)}</strong></span>)}</div>
              {ownerCard && <Section title="Réserve de l’entreprise" hint="Tout ce que vous achetez arrive ici. Vous la distribuez ensuite dans l’onglet « Distribution de crédits » ; ceux qui n’ont rien reçu l’utilisent aussi après leur commande gratuite du mois." list={[ownerCard]} render={(b) => <BuyerCard b={b} pick={pick} />} />}
              <AutoRechargePanel />
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t bg-background pt-3">
                <span className="text-sm" aria-live="polite">{lines.length === 0 ? "Aucune commande choisie" : <>{lines.length} ligne{lines.length > 1 ? "s" : ""} · <strong>Total {eurC(total)}</strong></>}</span>
                <Button disabled={busy || lines.length === 0} onClick={() => void pay()}>{busy ? "Redirection…" : `Payer ${lines.length ? eurC(total) : ""} en une fois`}</Button>
              </div>
            </TabsContent>
            <TabsContent value="distribuer"><DistributePanel buyers={buyers} onDone={() => void q.refetch()} /></TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
    </>
  );
}
