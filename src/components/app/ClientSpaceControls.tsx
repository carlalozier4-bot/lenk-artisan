import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Link2, ShieldOff } from "lucide-react";
import { createClientSpaceLink, revokeClientSpaceLinks } from "@/lib/client-portal.functions";
import { createClientInvite } from "@/lib/client-account.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Company } from "@/types/btp";

/** Lien privé unique d'un client : il liste tous ses chantiers ouverts, rangés par chantier. */
export function ClientSpaceControls({ company, clientId }: { company: Company; clientId: string }) {
  const invite = useServerFn(createClientInvite), create = useServerFn(createClientSpaceLink), revoke = useServerFn(revokeClientSpaceLinks);
  const [link, setLink] = useState(""), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  return (
    <div className="space-y-3 rounded-md border p-3">
      <div><div className="font-medium">Espace client (lien unique)</div><p className="text-xs text-muted-foreground">Un seul lien pour tous les chantiers de ce client, avec photos partagées et factures visibles, rangées par chantier. Un chantier disparaît 7 jours après sa date de fin.</p></div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy} onClick={async () => { setBusy(true); setMessage(""); try { const r = await invite({ data: { companyId: company.id, clientId, origin: window.location.origin } }); setLink(r.link); setMessage(r.emailed ? `Invitation envoyée à ${r.email}. Vous pouvez aussi copier le lien ci-dessous.` : `L'e-mail n'a pas pu partir (envoi non configuré) : transmettez ce lien à ${r.email}. Il est valable 7 jours.`); } catch (e) { setMessage(e instanceof Error ? e.message : "Invitation impossible"); } finally { setBusy(false); } }}><Link2 />Inviter le client (compte avec mot de passe)</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={async () => { setBusy(true); setMessage(""); try { const r = await create({ data: { companyId: company.id, clientId } }); setLink(`${window.location.origin}/client-portal#${r.token}`); setMessage("Lien créé : copiez-le maintenant, il ne sera plus affiché."); } catch (e) { setMessage(e instanceof Error ? e.message : "Création impossible"); } finally { setBusy(false); } }}><Link2 />Créer le lien du client</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={async () => { setBusy(true); try { await revoke({ data: { companyId: company.id, clientId } }); setLink(""); setMessage("Tous les liens de ce client sont révoqués."); } catch { setMessage("Révocation impossible"); } finally { setBusy(false); } }}><ShieldOff />Révoquer les liens</Button>
      </div>
      {link && <div className="flex gap-2"><Input aria-label="Lien privé du client" readOnly value={link} /><Button size="icon" variant="outline" aria-label="Copier le lien" onClick={() => void navigator.clipboard?.writeText(link)}><Copy /></Button></div>}
      {message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
    </div>
  );
}
