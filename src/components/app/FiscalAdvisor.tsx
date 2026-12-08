import { useEffect, useRef, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Send, Sparkles } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { askFiscalAdvisor, getFiscalAdvisorStatus } from "@/lib/fiscal-advisor.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel } from "./ui";

type Msg = { role: "user" | "assistant"; text: string };
const SUGGESTIONS = ["Où en suis-je par rapport aux seuils de TVA et de micro-entreprise ?", "Quelles charges déductibles ai-je peut-être oubliées ?", "Quel statut ou régime serait le plus avantageux pour mon activité ?", "Comment optimiser ma rémunération et mes cotisations ?"];

/** Conseiller fiscal du tableau de bord : analyse et optimisation à partir du profil réel de l'entreprise. */
export function FiscalAdvisor({ companyId }: { companyId: string }) {
  const ask = useServerFn(askFiscalAdvisor), statusFn = useServerFn(getFiscalAdvisorStatus), qc = useQueryClient();
  const [msgs, setMsgs] = useState<Msg[]>([]), [text, setText] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const status = useQuery({ queryKey: ["fiscal-status", companyId], queryFn: () => statusFn({ data: { companyId } }), retry: false });
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (msgs.length) end.current?.scrollIntoView({ block: "nearest" }); }, [msgs, busy]);
  async function send(question: string) {
    const q = question.trim(); if (q.length < 3 || busy) return;
    setError(""); setBusy(true); setText("");
    const history = msgs.slice(-6);
    setMsgs((m) => [...m, { role: "user", text: q }]);
    try { const r = await ask({ data: { companyId, question: q, history } }); setMsgs((m) => [...m, { role: "assistant", text: r.answer }]); }
    catch (err) {
      let msg = err instanceof Error ? err.message : "Réponse impossible";
      if (/<html|inactivity timeout|timed? ?out|failed to fetch/i.test(msg)) msg = "L’analyse a pris trop de temps. Reformulez avec une question plus précise et plus courte, puis réessayez.";
      try { const p = JSON.parse(msg) as Array<{ message?: string }>; setError(p.map((x) => x.message).filter(Boolean).join(" · ") || msg); } catch { setError(msg); }
    } finally { setBusy(false); void qc.invalidateQueries({ queryKey: ["fiscal-status", companyId] }); }
  }
  const st = status.data, left = st ? Math.max(0, st.free - st.used) : null, blocked = st ? left === 0 && st.credits === 0 : false;
  const submit = (e: FormEvent) => { e.preventDefault(); void send(text); };
  return (
    <Panel title="Conseiller fiscal IA" subtitle="Analyse et optimisation à partir de votre statut, de votre régime et de vos chiffres de l’année">
      <div className="space-y-3 p-4 text-sm">
        {msgs.length === 0 && <div className="grid gap-2 sm:grid-cols-2">{SUGGESTIONS.map((s) => <button key={s} type="button" disabled={busy || blocked} className="flex items-start gap-2 rounded-md border px-3 py-2 text-left hover:bg-muted disabled:opacity-50" onClick={() => void send(s)}><Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{s}</button>)}</div>}
        {msgs.length > 0 && <div className="max-h-[28rem] space-y-3 overflow-y-auto" aria-live="polite">{msgs.map((m, i) => <div key={i} className={m.role === "user" ? "ml-8 whitespace-pre-wrap rounded-md bg-primary/10 p-3 [overflow-wrap:anywhere]" : "mr-4 whitespace-pre-wrap rounded-md bg-muted p-3 [overflow-wrap:anywhere]"}>{m.text}</div>)}<div ref={end} /></div>}
        {busy && <p role="status" className="text-muted-foreground">Analyse de votre situation en cours… (quelques secondes)</p>}
        {error && <p role="alert" className="text-destructive">{error}</p>}
        {blocked && <p role="alert" className="rounded-md border border-warning bg-warning-soft p-3 font-medium">Votre question offerte du mois est utilisée.</p>}
        {!blocked && <form className="flex gap-2" onSubmit={submit}><Input aria-label="Votre question fiscale" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Posez votre question fiscale ou d’optimisation…" /><Button disabled={busy || text.trim().length < 3} aria-label="Envoyer la question fiscale"><Send /></Button></form>}
        {st && <p className="text-[11px] text-muted-foreground">{left} question{(left ?? 0) > 1 ? "s" : ""} offerte{(left ?? 0) > 1 ? "s" : ""} ce mois-ci (sur {st.free}){st.credits > 0 ? ` · ${st.credits} question${st.credits > 1 ? "s" : ""} achetée${st.credits > 1 ? "s" : ""}` : ""}. <Link to="/parametres" hash="mes-outils-ia" className="font-medium text-primary underline-offset-2 hover:underline">Acheter plus de questions</Link></p>}
        <p className="text-[11px] text-muted-foreground">Analyse indicative fondée sur vos données saisies et des sources officielles. Elle ne remplace pas votre expert-comptable.</p>
      </div>
    </Panel>
  );
}
