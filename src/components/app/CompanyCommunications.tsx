import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Lock } from "lucide-react";
import { lockSenderIdentity, saveSenderIdentity } from "@/lib/follow-up.functions";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Panel } from "./ui";
import { LockedSaveButton } from "./ProfileLockActions";

/** Identité d'expédition : « Enregistrer et verrouiller » (confirmation), ensuite bouton verrouillé + contact du support (justificatif). */
export function CompanyCommunications({ company }: { company: Company }) {
  const save = useServerFn(saveSenderIdentity), lock = useServerFn(lockSenderIdentity), qc = useQueryClient();
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [confirm, setConfirm] = useState(false), [form, setForm] = useState<FormData | null>(null);
  const locked = Boolean(company.sender_locked_at);
  function ask(e: FormEvent<HTMLFormElement>) { e.preventDefault(); if (locked) return; setForm(new FormData(e.currentTarget)); setConfirm(true); }
  async function saveAndLock() {
    setConfirm(false);
    if (!form) return;
    setBusy(true); setMessage("");
    try {
      await save({ data: { companyId: company.id, name: String(form.get("name")), email: String(form.get("email") ?? ""), replyTo: String(form.get("reply") ?? "") } });
      await lock({ data: { companyId: company.id } });
      await qc.invalidateQueries({ queryKey: ["company"] });
      setMessage("Identité enregistrée et verrouillée.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "Enregistrement impossible"); } finally { setBusy(false); }
  }
  return (
    <div>
      <Panel title="Identité d’expédition de l’entreprise">
        <form className="space-y-4 p-5 sm:p-6" onSubmit={ask}>
          <fieldset disabled={locked} className="m-0 min-w-0 border-0 p-0">
            <div className="grid gap-4 sm:grid-cols-3">
              <div><Label htmlFor="sender-name">Nom d’expédition souhaité</Label><Input id="sender-name" name="name" required defaultValue={company.sender_name || company.name} /></div>
              <div><Label htmlFor="sender-email">Adresse e-mail d’expédition souhaitée</Label><Input id="sender-email" name="email" type="email" defaultValue={company.sender_email_requested} /></div>
              <div><Label htmlFor="sender-reply">Adresse e-mail de réponse</Label><Input id="sender-reply" name="reply" type="email" defaultValue={company.reply_to_email || company.email} /></div>
            </div>
          </fieldset>
          {locked ? <LockedSaveButton company={company} /> : <Button disabled={busy}><Lock className="h-4 w-4" />{busy ? "Enregistrement…" : "Enregistrer et verrouiller"}</Button>}
          {message && <p role="status" className="text-sm">{message}</p>}
        </form>
      </Panel>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enregistrer et verrouiller l’identité d’expédition ?</AlertDialogTitle>
            <AlertDialogDescription>Le nom, l’adresse d’expédition et l’adresse de réponse seront enregistrés puis verrouillés. Toute modification passera ensuite par le support, sur présentation d’un justificatif.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Revenir vérifier</AlertDialogCancel><AlertDialogAction onClick={() => void saveAndLock()}>Oui, verrouiller</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
