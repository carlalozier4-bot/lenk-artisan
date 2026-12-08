import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ValidationActions } from "./ValidationActions";
import { Label } from "@/components/ui/label";
import { decideProposal, listMyProposals, listPendingProposals, proposeClient } from "@/lib/proposals.functions";

const STATUS = { pending_manager: "En attente de votre responsable", pending_final: "Validé par votre responsable : en attente de la direction", approved: "Validé", rejected: "Refusé" } as const;

/** Demandes de nouveaux clients à valider. Dirigeant : companyId fourni. Valideur désigné : sans companyId. */
export function PendingClients({ companyId }: { companyId?: string }) {
  const listFn = useServerFn(listPendingProposals), decideFn = useServerFn(decideProposal), qc = useQueryClient();
  const key = ["pending-clients", companyId ?? "validator"];
  const list = useQuery({ queryKey: key, queryFn: () => listFn({ data: companyId ? { companyId } : {} }), refetchInterval: 30_000, retry: false });
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false);

  async function decide(id: string, approve: boolean, note: string) {
    setBusy(true); setMessage("");
    try {
      const r = await decideFn({ data: { ...(companyId ? { companyId } : {}), id, approve, note } });
      setMessage(!approve ? "Demande refusée." : r.outcome === "forward" ? "Validation enregistrée : transmise à la direction." : "Client validé et ajouté à votre fichier.");
      await qc.invalidateQueries({ queryKey: key }); await qc.invalidateQueries({ queryKey: ["business"] }); await qc.invalidateQueries({ queryKey: ["pending-count"] });
    } catch (err) { setMessage(err instanceof Error ? err.message : "Action impossible"); }
    finally { setBusy(false); }
  }
  const rows = list.data ?? [];
  if (list.isError || (list.isSuccess && rows.length === 0 && !message)) return null;
  return (
    <section className="mb-6 space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-foreground dark:bg-amber-950/20">
      <h2 className="font-semibold">Nouveaux clients à valider ({rows.length}){companyId && rows.some((p) => p.status === "pending_final" && p.firstBy) ? <span className="ml-2 rounded-full bg-green-600 px-2 py-0.5 text-xs font-normal text-white">{rows.filter((p) => p.status === "pending_final" && p.firstBy).length} validé(s) par un responsable</span> : null}</h2>
      {message && <p role="status">{message}</p>}
      <ul className="divide-y">
        {rows.map((p) => (
          <li key={p.id} className="space-y-1 py-3">
            <p><strong>{[p.firstName, p.name].filter(Boolean).join(" ")}</strong> <span className="text-muted-foreground">· {p.clientType} · proposé par {p.by || "un salarié"}</span></p>
            <p className="text-muted-foreground">{[p.phone, p.email, [p.address, p.city].filter(Boolean).join(" "), p.siret && `SIRET ${p.siret}`].filter(Boolean).join(" · ") || "Aucune coordonnée"}</p>
            {p.notes && <p className="text-xs">{p.notes}</p>}
            {p.source === "voice" && <p className="text-xs text-muted-foreground"><span className="mr-1 rounded bg-info-soft px-1.5 py-0.5 text-info">Dicté à la voix</span>{p.transcript ? `« ${p.transcript} »` : ""}</p>}
            <ValidationActions item={p} isOwner={Boolean(companyId)} busy={busy} onDecide={decide} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Espace salarié : proposer un client et suivre ses demandes. */
export function ProposeClient() {
  const proposeFn = useServerFn(proposeClient), listFn = useServerFn(listMyProposals), qc = useQueryClient();
  const mine = useQuery({ queryKey: ["my-proposals"], queryFn: () => listFn(), retry: false });
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMessage("");
    const form = e.currentTarget, f = new FormData(form), g = (k: string) => String(f.get(k) ?? "");
    try {
      await proposeFn({ data: { name: g("name"), firstName: g("firstName"), clientType: g("clientType") as "particulier", phone: g("phone"), email: g("email"), address: g("address"), city: g("city"), siret: g("siret"), notes: g("notes") } });
      form.reset(); setMessage("Demande envoyée : votre responsable doit la valider."); await qc.invalidateQueries({ queryKey: ["my-proposals"] });
    } catch (err) { setMessage(err instanceof Error ? err.message : "Envoi impossible"); }
    finally { setBusy(false); }
  }
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <h2 className="font-semibold">Proposer un nouveau client</h2>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <div><Label htmlFor="c-name">Nom</Label><Input id="c-name" name="name" required maxLength={200} /></div>
        <div><Label htmlFor="c-first">Prénom</Label><Input id="c-first" name="firstName" maxLength={200} /></div>
        <div><Label htmlFor="c-type">Type</Label><select id="c-type" name="clientType" className="native-select w-full" defaultValue="particulier"><option value="particulier">Particulier</option><option value="professionnel">Professionnel</option><option value="public">Collectivité</option></select></div>
        <div><Label htmlFor="c-phone">Téléphone</Label><Input id="c-phone" name="phone" type="tel" maxLength={40} /></div>
        <div className="col-span-2"><Label htmlFor="c-email">E-mail</Label><Input id="c-email" name="email" type="email" maxLength={200} /></div>
        <div className="col-span-2"><Label htmlFor="c-address">Adresse</Label><Input id="c-address" name="address" maxLength={300} /></div>
        <div><Label htmlFor="c-city">Ville</Label><Input id="c-city" name="city" maxLength={120} /></div>
        <div><Label htmlFor="c-siret">SIRET (pro)</Label><Input id="c-siret" name="siret" maxLength={20} /></div>
        <div className="col-span-2"><Label htmlFor="c-notes">Remarque</Label><Input id="c-notes" name="notes" maxLength={1000} /></div>
        <Button className="col-span-2" disabled={busy}>Envoyer pour validation</Button>
      </form>
      {message && <p role="status" className="text-sm">{message}</p>}
      {(mine.data ?? []).length > 0 && (
        <ul className="divide-y text-sm">
          {mine.data?.map((p) => (
            <li key={p.id} className="py-2"><strong>{[p.firstName, p.name].filter(Boolean).join(" ")}</strong> · {STATUS[p.status as keyof typeof STATUS] ?? p.status}{p.status === "rejected" && p.decisionNote ? <span className="block text-xs text-muted-foreground">Motif : {p.decisionNote}</span> : null}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
