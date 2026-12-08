import { useEffect, useRef, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, Send, X } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { askAssistant, getChatStatus, startChatCheckout } from "@/lib/assistant.functions";
import { CHAT_PACKS } from "@/lib/billing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Msg = { role: "user" | "assistant"; text: string };
const SUGGESTIONS = ["Quand libérer la retenue de garantie ?", "Comment relancer une facture impayée ?", "Qu'est-ce que l'autoliquidation de TVA ?"];

/** Bulle de chat en bas à droite : questions sur l'application et sur le droit du BTP. */
export function AssistantBubble({ companyId }: { companyId: string }) {
  const ask = useServerFn(askAssistant), statusFn = useServerFn(getChatStatus), buy = useServerFn(startChatCheckout), qc = useQueryClient();
  const [open, setOpen] = useState(false), [msgs, setMsgs] = useState<Msg[]>([]), [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const status = useQuery({ queryKey: ["chat-status", companyId], queryFn: () => statusFn({ data: { companyId } }), enabled: open, retry: false });
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs, busy, open]);

  async function send(question: string) {
    const q = question.trim(); if (!q || busy) return;
    setError(""); setBusy(true); setText("");
    const history = msgs.slice(-8);
    setMsgs((m) => [...m, { role: "user", text: q }]);
    try {
      const r = await ask({ data: { companyId, question: q, history } });
      setMsgs((m) => [...m, { role: "assistant", text: r.answer }]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Réponse impossible";
      try { const p = JSON.parse(msg) as Array<{ message?: string }>; setError(p.map((x) => x.message).filter(Boolean).join(" · ") || msg); } catch { setError(msg); }
    } finally { setBusy(false); void qc.invalidateQueries({ queryKey: ["chat-status", companyId] }); }
  }
  async function purchase(pack: keyof typeof CHAT_PACKS) {
    setBusy(true); setError("");
    try { const r = await buy({ data: { pack } }); if (r.url) window.location.assign(r.url); }
    catch (err) { setError(err instanceof Error ? err.message : "Achat impossible"); setBusy(false); }
  }
  const st = status.data, left = st ? Math.max(0, st.free - st.used) : null, blocked = st ? left === 0 && st.credits === 0 : false;
  const submit = (e: FormEvent) => { e.preventDefault(); void send(text); };

  return (
    <div className="fixed bottom-4 right-4 z-40 print:hidden">
      {open ? (
        <section aria-label="Assistant LENK OS" className="flex h-[min(32rem,80dvh)] w-[min(24rem,calc(100vw-2rem))] flex-col rounded-lg border bg-card shadow-lg">
          <header className="flex items-center justify-between border-b px-3 py-2"><h2 className="text-sm font-semibold">Assistant LENK OS</h2><Button size="icon" variant="ghost" aria-label="Fermer l’assistant" onClick={() => setOpen(false)}><X /></Button></header>
          <div className="min-w-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden p-3 text-sm" aria-live="polite">
            {msgs.length === 0 && (
              <div className="space-y-2"><p className="text-muted-foreground">Posez une question sur l’application ou sur le droit du BTP (garanties, sous-traitance, recouvrement, TVA).</p>
                {SUGGESTIONS.map((s) => <button key={s} className="block w-full rounded-md border px-3 py-2 text-left hover:bg-muted" onClick={() => void send(s)}>{s}</button>)}</div>
            )}
            {msgs.map((m, i) => <div key={i} className={m.role === "user" ? "ml-8 min-w-0 whitespace-pre-wrap rounded-md bg-primary/10 p-2 [overflow-wrap:anywhere]" : "mr-8 min-w-0 whitespace-pre-wrap rounded-md bg-muted p-2 [overflow-wrap:anywhere]"}>{m.text}</div>)}
            {busy && <p role="status" className="text-muted-foreground">L’assistant réfléchit…</p>}
            {error && <p role="alert" className="text-destructive">{error}</p>}
            <div ref={end} />
          </div>
          {st && <p className="border-t px-3 py-1.5 text-[11px] text-muted-foreground">{left} message{(left ?? 0) > 1 ? "s" : ""} offert{(left ?? 0) > 1 ? "s" : ""} ce mois-ci (sur {st.free}){st.credits > 0 ? ` · ${st.credits} message${st.credits > 1 ? "s" : ""} acheté${st.credits > 1 ? "s" : ""}` : ""}</p>}
          {blocked ? (
            <div className="space-y-2 border-t p-3 text-sm">
              <p className="font-medium">Vos {st?.free ?? 0} messages offerts du mois sont utilisés.</p>
              <p className="text-xs text-muted-foreground">Achetez des messages pour continuer (ils n’expirent pas). Cela n’entame pas vos lectures IA de factures.</p>
              <div className="grid grid-cols-2 gap-2">{Object.values(CHAT_PACKS).map((p) => <Button key={p.key} type="button" size="sm" variant="outline" disabled={busy} onClick={() => void purchase(p.key)}>{p.credits} message{p.credits > 1 ? "s" : ""} · {(p.amount / 100).toLocaleString("fr-FR", { minimumFractionDigits: p.amount % 100 ? 2 : 0 })} €</Button>)}</div>
              <p className="text-[11px] text-muted-foreground">Paiement sécurisé par Stripe. Le message à l’unité coûte 1,50 € : les packs reviennent moins cher.</p>
            </div>
          ) : (
          <form className="flex gap-2 border-t p-2" onSubmit={submit}>
            <Input aria-label="Votre question" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Votre question…" />
            <Button size="icon" disabled={busy || text.trim().length < 2} aria-label="Envoyer"><Send /></Button>
          </form>
          )}
          <p className="px-3 pb-2 text-[11px] text-muted-foreground">Information générale : ne remplace pas un avocat ni un comptable. Les messages de l’assistant sont comptés à part des lectures IA de factures.</p>
        </section>
      ) : (
        <Button className="h-12 rounded-full shadow-lg" onClick={() => setOpen(true)}><MessageCircle />Assistant</Button>
      )}
    </div>
  );
}
