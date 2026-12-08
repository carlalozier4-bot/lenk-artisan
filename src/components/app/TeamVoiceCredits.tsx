import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { getTeamVoice, giveTeamVoice, requestVoiceWaiver, shareTeamVoiceEvenly } from "@/lib/voice-credits.functions";
import type { VoiceCommand } from "@/lib/voice";

const SHORT: Record<VoiceCommand, string> = { client: "Nouveau client", report: "Compte rendu", quote: "Devis" };

/** Chef d'équipe : partager équitablement les dictées de comptes rendus entre les membres qui en ont besoin. Nouveau client et devis restent les siens. Invisible pour les autres. */
export function TeamVoiceCredits() {
  const getFn = useServerFn(getTeamVoice), giveFn = useServerFn(giveTeamVoice), shareFn = useServerFn(shareTeamVoiceEvenly), waiverFn = useServerFn(requestVoiceWaiver), qc = useQueryClient();
  const q = useQuery({ queryKey: ["team-voice"], queryFn: () => getFn(), retry: false });
  const [to, setTo] = useState(""), [qty, setQty] = useState("1"), [extra, setExtra] = useState("1"), [message, setMessage] = useState("");
  const done = (m: string) => { setMessage(m); void qc.invalidateQueries({ queryKey: ["team-voice"] }); void qc.invalidateQueries({ queryKey: ["voice-status"] }); };
  const fail = (e: unknown) => setMessage(e instanceof Error ? e.message : "Opération impossible.");
  const give = useMutation({ mutationFn: () => giveFn({ data: { toUserId: to, command: "report" as const, qty: Number(qty) } }), onSuccess: (r) => done(`Commandes données. Il vous en reste ${r.left}.`), onError: fail });
  const share = useMutation({ mutationFn: () => shareFn(), onSuccess: (r) => done(`${r.given} commande${r.given > 1 ? "s" : ""} réparties à niveau égal entre ${r.members} membre${r.members > 1 ? "s" : ""}.`), onError: fail });
  const ask = useMutation({ mutationFn: () => waiverFn({ data: { qty: Number(extra) } }), onSuccess: () => done("Demande envoyée à la direction : vous serez prévenu de sa décision."), onError: fail });
  if (!q.data || !q.data.leader) return null;
  const data = q.data, room = data.balances.find((b) => b.command === "report")?.canGive ?? 0;
  const member = data.members.find((m) => m.userId === to), n = Math.floor(Number(qty));
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4" aria-label="Commandes vocales de mon équipe">
      <h2 className="font-semibold">Commandes vocales de mon équipe</h2>
      <p className="text-xs text-muted-foreground">Équipe « {data.team} ». Vous partagez les comptes rendus entre vos membres de façon équitable : personne ne peut recevoir plus que les autres, ceux qui n’en ont plus passent d’abord. Vous gardez 25 % de ce que vous avez reçu, et vos commandes « nouveau client » et « devis » restent entièrement à vous.</p>
      <ul className="grid gap-2 text-sm sm:grid-cols-3">{data.balances.map((b) => (
        <li key={b.command} className="rounded-md border p-2"><span className="block font-medium">{SHORT[b.command]}</span><span className="tabular">{b.credits} en réserve</span>
          <span className="block text-xs text-muted-foreground">{b.shareable ? `dont ${b.canGive} partageable${b.canGive > 1 ? "s" : ""}` : "gardées pour vous"}</span></li>
      ))}</ul>
      {data.members.length === 0 ? <p className="text-xs text-muted-foreground">Aucun membre de votre équipe n’a encore de compte LENK OS.</p> : (
        <>
          <ul className="divide-y rounded-md border text-sm">{data.members.map((m) => (
            <li key={m.userId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"><span>{m.name}{m.post && <span className="ml-2 text-xs text-muted-foreground">{m.post}</span>}</span><span className="tabular text-xs text-muted-foreground">{m.reportCredits} compte{m.reportCredits > 1 ? "s" : ""} rendu{m.reportCredits > 1 ? "s" : ""} · peut recevoir {m.canReceive}</span></li>
          ))}</ul>
          <Button disabled={room < 1 || share.isPending} onClick={() => share.mutate()}>{share.isPending ? "Partage…" : "Partager équitablement"}</Button>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs sm:col-span-2"><span className="mb-1 block font-medium">Ou donner à un membre</span>
              <select aria-label="Membre de l’équipe" className="native-select w-full" value={to} onChange={(e) => setTo(e.target.value)}><option value="">Choisir…</option>{data.members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}</select></label>
            <label className="block text-xs"><span className="mb-1 block font-medium">Quantité (comptes rendus)</span>
              <input aria-label="Quantité à donner" className="native-select w-full" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} /></label>
          </div>
          <Button variant="outline" disabled={!member || !(n >= 1) || n > member.canReceive || give.isPending} onClick={() => give.mutate()}>{give.isPending ? "Envoi…" : "Donner ces commandes"}</Button>
        </>
      )}
      {data.members.length > 0 && (
        <div className="space-y-2 rounded-md border border-dashed p-3 text-sm">
          <p className="font-medium">Donner au-delà de vos 25 % ?</p>
          <p className="text-xs text-muted-foreground">Si vous voulez donner une partie de ce que vous gardez, la direction doit d’abord l’autoriser.</p>
          {data.waiver && <p role="status" className="text-xs">{data.waiver.status === "pending" ? `Demande de ${data.waiver.qty} commande(s) en attente de la direction.` : data.waiver.status === "approved" ? `Dernière demande (${data.waiver.qty}) acceptée : vous pouvez donner davantage.` : `Dernière demande (${data.waiver.qty}) refusée${data.waiver.note ? ` : ${data.waiver.note}` : "."}`}</p>}
          <div className="flex flex-wrap items-end gap-2">
            <label className="block text-xs"><span className="mb-1 block font-medium">Commandes en plus</span><input aria-label="Commandes supplémentaires demandées" className="native-select w-24" inputMode="numeric" value={extra} onChange={(e) => setExtra(e.target.value.replace(/\D/g, ""))} /></label>
            <Button size="sm" variant="outline" disabled={!(Number(extra) >= 1) || ask.isPending || data.waiver?.status === "pending"} onClick={() => ask.mutate()}>{ask.isPending ? "Envoi…" : "Demander l’autorisation à la direction"}</Button>
          </div>
        </div>
      )}
      {message && <p role="status" className="text-sm">{message}</p>}
    </section>
  );
}
