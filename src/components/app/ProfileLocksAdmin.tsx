import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { DataTable, Panel } from "./ui";
import { listProfileLocks, setProfileLock } from "@/lib/admin.functions";

const dateFr = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });

/** Espace gestion : verrouillage des informations d'entreprise. Le support déverrouille uniquement sur présentation d'un justificatif. */
export function ProfileLocksAdmin() {
  const listFn = useServerFn(listProfileLocks), setFn = useServerFn(setProfileLock), qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-profile-locks"], queryFn: () => listFn(), retry: false });
  const [busy, setBusy] = useState(""), [msg, setMsg] = useState("");
  async function change(id: string, name: string, locked: boolean, target: "profile" | "sender" = "profile") {
    if (!locked && !window.confirm(`Déverrouiller ${target === "sender" ? "l’identité d’expédition" : "les informations"} de « ${name} » ? À faire uniquement sur présentation d’un justificatif.`)) return;
    setBusy(id); setMsg("");
    try { await setFn({ data: { companyId: id, locked, target } }); await qc.invalidateQueries({ queryKey: ["admin-profile-locks"] }); setMsg(locked ? `« ${name} » verrouillée.` : `« ${name} » déverrouillée : le dirigeant peut modifier puis revalider.`); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Modification impossible"); } finally { setBusy(""); }
  }
  return (
    <div className="mt-6">
      <Panel title="Informations d’entreprise verrouillées" subtitle="Après « Valider définitivement », le dirigeant ne peut plus rien modifier. Déverrouillez sur présentation d’un justificatif.">
        {msg && <p role="status" className="px-4 pt-3 text-sm">{msg}</p>}
        {q.error && <p role="alert" className="px-4 pt-3 text-sm text-destructive">Liste indisponible</p>}
        <DataTable rows={q.data ?? []} cols={[
          { key: "n", label: "Entreprise", render: (c) => <span className="font-medium">{c.name}<span className="block text-xs font-normal text-muted-foreground">{c.email}</span></span> },
          { key: "s", label: "État", render: (c) => c.lockedAt ? <span>Verrouillée le {dateFr(c.lockedAt)}</span> : <span className="text-muted-foreground">Modifiable</span> },
          { key: "a", label: "Action", render: (c) => c.lockedAt
            ? <Button size="sm" variant="outline" disabled={busy === c.id} onClick={() => void change(c.id, c.name, false)}>Déverrouiller</Button>
            : <Button size="sm" variant="ghost" disabled={busy === c.id} onClick={() => void change(c.id, c.name, true)}>Verrouiller</Button> },
          { key: "e", label: "Identité d’expédition", render: (c) => <span className="flex flex-wrap items-center gap-2">{c.senderLockedAt ? <span>Verrouillée le {dateFr(c.senderLockedAt)}</span> : <span className="text-muted-foreground">Modifiable</span>}{c.senderLockedAt ? <Button size="sm" variant="outline" disabled={busy === c.id} onClick={() => void change(c.id, c.name, false, "sender")}>Déverrouiller</Button> : null}</span> },
        ]} />
      </Panel>
    </div>
  );
}
