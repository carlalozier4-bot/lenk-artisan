import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { decideVoiceWaiver, listVoiceWaivers } from "@/lib/voice-credits.functions";

/** Dirigeant : un chef d'équipe demande à donner au-delà de son quota de 25 % de comptes rendus. */
export function PendingWaivers() {
  const listFn = useServerFn(listVoiceWaivers), decideFn = useServerFn(decideVoiceWaiver), qc = useQueryClient();
  const q = useQuery({ queryKey: ["voice-waivers"], queryFn: () => listFn(), refetchInterval: 30_000, retry: false });
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  async function decide(id: string, approve: boolean) {
    setBusy(true); setMsg("");
    try { await decideFn({ data: { id, approve, note: approve ? "" : "Refusé par la direction" } }); setMsg(approve ? "Autorisation accordée." : "Demande refusée."); await qc.invalidateQueries({ queryKey: ["voice-waivers"] }); void qc.invalidateQueries({ queryKey: ["pending-count"] }); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Décision impossible."); } finally { setBusy(false); }
  }
  const rows = q.data ?? [];
  if (q.isError || (rows.length === 0 && !msg)) return null;
  return (
    <section className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm dark:bg-amber-950/20">
      <h2 className="font-semibold">Demandes de commandes vocales ({rows.length})</h2>
      {msg && <p role="status">{msg}</p>}
      <ul className="divide-y">{rows.map((w) => (
        <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span><strong>{w.leader}</strong> (chef d’équipe) veut donner <strong>{w.qty}</strong> compte{w.qty > 1 ? "s" : ""} rendu en plus de son quota de 25 %.</span>
          <span className="flex gap-2"><Button size="sm" disabled={busy} onClick={() => void decide(w.id, true)}>Autoriser</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => void decide(w.id, false)}>Refuser</Button></span>
        </li>
      ))}</ul>
    </section>
  );
}
