import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Item = { id: string; status: string; by: string; firstBy: string; firstAt: string | null; firstNote: string };
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

/** Étape de validation d'une demande : qui a proposé, qui a déjà validé, boutons adaptés au niveau (responsable ou direction). */
export function ValidationActions({ item, isOwner, busy, onDecide }: { item: Item; isOwner: boolean; busy: boolean; onDecide: (id: string, approve: boolean, note: string) => void }) {
  const [note, setNote] = useState(""), [refusing, setRefusing] = useState(false);
  const firstLevel = item.status === "pending_manager" && !isOwner;
  return (
    <div className="space-y-2 pt-1">
      {item.status === "pending_final" && item.firstBy && (
        <p className="rounded bg-green-100 px-2 py-1 text-xs text-green-900">Validé par <strong>{item.firstBy}</strong> le {when(item.firstAt)}{item.firstNote ? ` — « ${item.firstNote} »` : ""}</p>
      )}
      {item.status === "pending_final" && !item.firstBy && <p className="text-xs text-muted-foreground">Proposé directement à la direction (pas de responsable d’équipe).</p>}
      {item.status === "pending_manager" && isOwner && <p className="text-xs text-muted-foreground">En attente de la 1re validation du responsable de {item.by || "ce salarié"}. Vous pouvez trancher directement.</p>}
      <Input placeholder={refusing ? "Motif du refus (obligatoire)" : "Note (facultatif)"} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className="max-w-md" />
      <div className="flex flex-wrap gap-2">
        {!refusing && <Button size="sm" disabled={busy} onClick={() => onDecide(item.id, true, note)}>{firstLevel ? "Valider et transmettre à la direction" : "Valider définitivement"}</Button>}
        {refusing
          ? <><Button size="sm" variant="destructive" disabled={busy || note.trim().length < 3} onClick={() => onDecide(item.id, false, note)}>Confirmer le refus</Button><Button size="sm" variant="ghost" onClick={() => setRefusing(false)}>Annuler</Button></>
          : <Button size="sm" variant="outline" disabled={busy} onClick={() => setRefusing(true)}>Refuser</Button>}
      </div>
    </div>
  );
}
