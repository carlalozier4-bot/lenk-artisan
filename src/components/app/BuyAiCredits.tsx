import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { startPackCheckout } from "@/lib/billing.functions";
import { startChatCheckout } from "@/lib/assistant.functions";
import { startAnalysisCheckout, startImportCheckout } from "@/lib/ledger-analysis.functions";
import { getAiAutoRecharge, saveAiAutoRecharge } from "@/lib/ai-credits.functions";
import { AI_CAP_CHOICES, AI_TOOL_DEFS, defaultAiAutoRecharge, packOf, type AiAutoRecharge, type AiToolKey } from "@/lib/ai-tools";

const eurC = (cents: number) => `${(cents / 100).toLocaleString("fr-FR", { minimumFractionDigits: cents % 100 ? 2 : 0 })} €`;

export const CARRY_OVER_NOTE = "Les crédits achetés n’expirent jamais : ce que vous n’utilisez pas ce mois-ci se reporte automatiquement sur les mois suivants, en plus des crédits offerts à l’inscription et du quota gratuit qui se renouvelle chaque mois.";

/** Rachat automatique d'un outil : le dirigeant fixe le seuil, le pack et un plafond mensuel, donne son accord, et peut couper à tout moment. */
function AutoRechargePanel({ tool }: { tool: AiToolKey }) {
  const getFn = useServerFn(getAiAutoRecharge), saveFn = useServerFn(saveAiAutoRecharge), qc = useQueryClient();
  const def = AI_TOOL_DEFS[tool];
  const q = useQuery({ queryKey: ["ai-autorecharge"], queryFn: () => getFn(), retry: false });
  const [s, setS] = useState<AiAutoRecharge>(defaultAiAutoRecharge(tool)), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const cur = q.data?.tools[tool];
  useEffect(() => { if (cur) setS(cur.settings); }, [cur]);
  if (!q.data || !cur) return null;
  const pack = packOf(tool, s.pack) ?? def.packs[0]!;
  async function save(next: AiAutoRecharge) {
    setBusy(true); setMsg("");
    try { await saveFn({ data: next }); await qc.invalidateQueries({ queryKey: ["ai-autorecharge"] }); setMsg(next.enabled ? "Rachat automatique activé." : "Rachat automatique coupé."); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Enregistrement impossible."); } finally { setBusy(false); }
  }
  return (
    <section className="space-y-3 rounded-lg border border-amber-300 bg-amber-50/60 p-3 dark:bg-amber-950/10" aria-label={`Rachat automatique : ${def.unit}s`}>
      <h3 className="text-sm font-semibold">Rachat automatique {cur.settings.enabled ? <span className="ml-1 rounded-full bg-green-600 px-2 py-0.5 text-[11px] font-normal text-white">Actif</span> : <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal text-muted-foreground">Désactivé</span>}</h3>
      <p className="text-xs text-muted-foreground">Quand votre réserve passe sous le seuil que vous choisissez, un pack est racheté tout seul sur votre carte : vous n’êtes jamais bloqué en plein travail.</p>
      {cur.lastError && <p role="alert" className="text-sm text-destructive">Rachat mis en pause : {cur.lastError}</p>}
      {q.data.hasCard === false && <p className="text-xs text-amber-800 dark:text-amber-300">Aucune carte n’est encore enregistrée : activez le rachat puis faites un premier achat ici, votre carte sera alors mémorisée chez Stripe.</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-xs"><span className="mb-1 block font-medium">Racheter quand il reste moins de</span>
          <select aria-label="Seuil de rachat" className="native-select w-full" value={s.threshold} onChange={(e) => setS({ ...s, threshold: Number(e.target.value) })}>{def.thresholds.map((n) => <option key={n} value={n}>{n} {def.unit}{n > 1 ? "s" : ""}</option>)}</select></label>
        <label className="block text-xs"><span className="mb-1 block font-medium">Pack racheté</span>
          <select aria-label="Pack racheté" className="native-select w-full" value={s.pack} onChange={(e) => setS({ ...s, pack: e.target.value })}>{def.packs.map((p) => <option key={p.key} value={p.key}>{p.label} · {eurC(p.amount)}</option>)}</select></label>
        <label className="block text-xs"><span className="mb-1 block font-medium">Plafond par mois</span>
          <select aria-label="Plafond mensuel" className="native-select w-full" value={s.monthlyCapCents} onChange={(e) => setS({ ...s, monthlyCapCents: Number(e.target.value) })}>{AI_CAP_CHOICES.map((n) => <option key={n} value={n}>{eurC(n)}</option>)}</select></label>
      </div>
      <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={s.consent} onChange={(e) => setS({ ...s, consent: e.target.checked })} />
        <span>J’autorise LENK OS à prélever automatiquement {eurC(pack.amount)} ({pack.label}) sur ma carte enregistrée chez Stripe à chaque déclenchement, dans la limite de {eurC(s.monthlyCapCents)} par mois. Je peux couper ce rachat à tout moment ; il s’arrête de lui-même si un paiement échoue.</span></label>
      <p className="text-xs text-muted-foreground">Déjà prélevé automatiquement ce mois-ci pour cet outil : <strong>{eurC(cur.spentCents)}</strong>.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy || !s.consent} onClick={() => void save({ ...s, enabled: true })}>{cur.settings.enabled ? "Enregistrer les réglages" : "Activer le rachat automatique"}</Button>
        {cur.settings.enabled && <Button size="sm" variant="outline" disabled={busy} onClick={() => void save({ ...s, enabled: false })}>Couper</Button>}
      </div>
      {msg && <p role="status" className="text-xs">{msg}</p>}
    </section>
  );
}

/** « Acheter plus de … » : packs à acheter une fois (paiement Stripe) + rachat automatique. Réservé au dirigeant ; les autres ne voient rien. */
export function BuyAiCredits({ tool }: { tool: AiToolKey }) {
  const getFn = useServerFn(getAiAutoRecharge), packFn = useServerFn(startPackCheckout), chatFn = useServerFn(startChatCheckout), anaFn = useServerFn(startAnalysisCheckout), impFn = useServerFn(startImportCheckout);
  const q = useQuery({ queryKey: ["ai-autorecharge"], queryFn: () => getFn(), retry: false });
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(""), [error, setError] = useState("");
  const def = AI_TOOL_DEFS[tool];
  // Réservé au dirigeant : la requête échoue pour les autres.
  if (!q.data) return null;
  const manual = def.packs;
  async function buy(key: string) {
    setBusy(key); setError("");
    try {
      const r = tool === "receipts" ? await packFn({ data: { pack: key } }) : tool === "chat" ? await chatFn({ data: { pack: key } }) : tool === "analyses" ? await anaFn({ data: { pack: key } }) : await impFn();
      if (r.url) window.location.assign(r.url); else setBusy("");
    } catch (e) { setError(e instanceof Error ? e.message : "Paiement indisponible."); setBusy(""); }
  }
  return (
    <>
      <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline" onClick={() => setOpen(true)}><ShoppingCart className="h-3.5 w-3.5" />{def.buyLabel}</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{def.buyLabel}</DialogTitle>
            <DialogDescription>{CARRY_OVER_NOTE}</DialogDescription>
          </DialogHeader>
          <ul className="grid gap-2 sm:grid-cols-2">
            {manual.map((p) => (
              <li key={p.key} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <span className="text-sm"><strong>{p.label}</strong><span className="block text-xs text-muted-foreground">{eurC(p.amount)}{p.credits > 1 ? ` · ${eurC(Math.round(p.amount / p.credits))} l’unité` : ""}</span></span>
                <Button size="sm" disabled={busy !== ""} onClick={() => void buy(p.key)}>{busy === p.key ? "Redirection…" : "Acheter"}</Button>
              </li>
            ))}
          </ul>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <AutoRechargePanel tool={tool} />
        </DialogContent>
      </Dialog>
    </>
  );
}
