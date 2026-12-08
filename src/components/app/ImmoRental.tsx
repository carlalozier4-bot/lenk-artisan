import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CalendarPlus,
  FileDown,
  HandCoins,
  Mail,
  Calculator,
  FolderOpen,
  Upload,
  Mic,
  PenLine,
  Percent,
  Square,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  applyRentRevision,
  regularizeCharges,
  getRentCallDay,
  listRentMatches,
  confirmRentMatch,
  saveRentCallDay,
  buildOwnerStatement,
  sendRentReceiptEmail,
  generateRentCalls,
  markPayoutPaid,
  markRentReminder,
  recordRentPayment,
  returnDeposit,
  sendInspectionCode,
  sendLeaseCode,
  signInspection,
  signLease,
} from "@/lib/immo-rental.functions";
import { inviteTenant } from "@/lib/immo-tenant.functions";
import {
  confirmOwnerPayment,
  getOwnerBilling,
  inviteOwner,
  listOwnerAccess,
  refreshOwnerStripe,
  saveOwnerBilling,
  setOwnerAccess,
  startOwnerStripeConnect,
} from "@/lib/immo-owner-account.functions";
import {
  inspectionPdf,
  leaseContractPdf,
  ownerStatementPdf,
  rentReceiptPdf,
} from "@/lib/immo-rental-pdf";
import { getImmoDocumentUrl, listImmoDocuments, saveImmoDocument } from "@/lib/immo-docs.functions";
import { LETTERS, letterPdf, type LetterKind } from "@/lib/immo-letters-pdf";
import { callStatus, depositDeadline, revisedRent } from "@/lib/immo-rental";
import { eur } from "@/lib/fmt";
import type { Row } from "@/lib/immo";
import type { Company } from "@/types/btp";
import { OwnerAlerts } from "./OwnerAlerts";
import { SignaturePad } from "./ImmoCollabSpace";
import { EdlRoomsDialog, loadEdlFilled } from "./ImmoEdlRooms";
import { dictatePayoutNote } from "@/lib/immo-voice.functions";
import { blobToBase64, useVoiceRecorder } from "./useVoiceRecorder";

const num = (v: unknown) => Number(v ?? 0) || 0;
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Opération impossible");
const agencyOf = (c: Company) => ({
  name: String(c.name ?? ""),
  info: [
    (c as Record<string, unknown>)["address"],
    (c as Record<string, unknown>)["siret"]
      ? `SIRET ${(c as Record<string, unknown>)["siret"]}`
      : "",
    (c as Record<string, unknown>)["qualibat_number"]
      ? `Carte ${(c as Record<string, unknown>)["qualibat_number"]}`
      : "",
  ]
    .filter(Boolean)
    .join(" · "),
});

const toBase64 = (bytes: Uint8Array) => {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

function download(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export type RentalCtx = {
  company: Company;
  refs: Partial<Record<string, Row[]>>;
  refresh: () => Promise<unknown> | void;
};

function Modal({
  open,
  onOpenChange,
  title,
  description,
  error,
  children,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Loyers : générer les appels du mois. */
export function RentCallsHeader({ ctx, rows }: { ctx: RentalCtx; rows: Row[] }) {
  const gen = useServerFn(generateRentCalls),
    readDay = useServerFn(getRentCallDay),
    saveDay = useServerFn(saveRentCallDay);
  const [callDay, setCallDay] = useState("26"),
    [dayMsg, setDayMsg] = useState("");
  useEffect(() => {
    readDay({ data: { companyId: ctx.company.id } })
      .then((r) => setCallDay(String(r.day)))
      .catch(() => undefined);
  }, [readDay, ctx.company.id]);
  async function saveCallDay() {
    setDayMsg("");
    try {
      const r = await saveDay({ data: { companyId: ctx.company.id, day: Number(callDay) } });
      setDayMsg(
        `Enregistré : chaque ${r.day} du mois, les loyers du mois suivant sont créés pour tous les baux.`,
      );
    } catch (e) {
      setDayMsg(errMsg(e));
    }
  }
  const [month, setMonth] = useState(today().slice(0, 7)),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  async function go() {
    setBusy(true);
    setMsg("");
    try {
      const r = await gen({ data: { companyId: ctx.company.id, month } });
      await ctx.refresh();
      setMsg(
        r.created
          ? `${r.created} appel${r.created > 1 ? "s" : ""} de loyer créé${r.created > 1 ? "s" : ""}.`
          : "Tous les appels de ce mois existent déjà.",
      );
    } catch (e) {
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <OwnerAlerts companyId={ctx.company.id} />
      <RentBankMatches ctx={ctx} />
      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
        <div>
          <Label htmlFor="rc-month">Mois</Label>
          <Input
            id="rc-month"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="mt-1 w-44"
          />
        </div>
        <Button onClick={go} disabled={busy || !month}>
          <CalendarPlus />
          {busy ? "Création…" : "Générer les loyers du mois"}
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {msg ||
            "Crée l'appel de loyer de chaque bail en cours (au prorata le mois d'entrée ou de sortie)."}
        </p>
        <div className="flex w-full flex-wrap items-end gap-3 border-t pt-3">
          <div>
            <Label htmlFor="rc-day">Création automatique le (jour du mois)</Label>
            <Input
              id="rc-day"
              type="number"
              min="1"
              max="28"
              value={callDay}
              onChange={(e) => setCallDay(e.target.value)}
              className="mt-1 w-28"
            />
          </div>
          <Button variant="outline" onClick={() => void saveCallDay()}>
            Enregistrer
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {dayMsg ||
              "Ce jour-là, chaque mois, les appels de loyer du mois suivant se créent tout seuls pour tous les baux. La date de paiement de chaque locataire se règle dans son bail."}
          </p>
        </div>
      </div>
    </>
  );
}

export function RentCallActions({ ctx, row }: { ctx: RentalCtx; row: Row }) {
  const pay = useServerFn(recordRentPayment),
    remind = useServerFn(markRentReminder),
    archive = useServerFn(saveImmoDocument),
    sendReceipt = useServerFn(sendRentReceiptEmail);
  const lease = (ctx.refs["immo_leases"] ?? []).find((l) => l.id === row.lease_id);
  const property = (ctx.refs["immo_properties"] ?? []).find((p) => p.id === lease?.property_id);
  const due = num(row.amount_due),
    paid = num(row.amount_paid),
    left = Math.max(0, Math.round((due - paid) * 100) / 100);
  const [open, setOpen] = useState(false),
    [amount, setAmount] = useState(String(left)),
    [date, setDate] = useState(today()),
    [busy, setBusy] = useState(false),
    [withReceipt, setWithReceipt] = useState(true),
    [mailOpen, setMailOpen] = useState(false),
    [mailTo, setMailTo] = useState(""),
    [mailMsg, setMailMsg] = useState(""),
    [error, setError] = useState("");
  async function save() {
    setBusy(true);
    setError("");
    try {
      await pay({
        data: { companyId: ctx.company.id, callId: row.id, amount: Number(amount), paidOn: date },
      });
      // Reçu / quittance généré tout de suite avec le montant qui vient d'être encaissé.
      if (withReceipt) {
        await receipt({ ...row, amount_paid: Math.round((paid + Number(amount)) * 100) / 100 });
      }
      await ctx.refresh();
      setOpen(false);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function receipt(call: Row = row) {
    if (!lease || !property) {
      setError("Bail ou bien introuvable : rechargez la page puis réessayez.");
      return;
    }
    try {
      const paidNow = num(call.amount_paid);
      const bytes = await rentReceiptPdf({
        agency: agencyOf(ctx.company),
        property,
        lease,
        call,
      });
      const full = paidNow >= due;
      download(
        bytes,
        `${full ? "quittance" : "recu"}-${String(row.period).slice(0, 7)}-${String(lease.tenant_name).replace(/\W+/g, "-")}.pdf`,
      );
      // Copie conservée dans l'historique du bail (une seule fois par montant encaissé).
      await archive({
        data: {
          companyId: ctx.company.id,
          leaseId: String(lease.id),
          callId: row.id,
          kind: full ? "quittance" : "recu",
          label: `${full ? "Quittance" : "Reçu"} ${String(row.period).slice(0, 7)} · ${String(lease.tenant_name)}`,
          period: String(row.period).slice(0, 10),
          amount: paidNow,
          pdf: toBase64(bytes),
        },
      }).catch(() => undefined);
    } catch (e) {
      setError(errMsg(e));
    }
  }
  async function sendByMail() {
    if (!lease || !property) return;
    setBusy(true);
    setMailMsg("");
    try {
      const bytes = await rentReceiptPdf({
        agency: agencyOf(ctx.company),
        property,
        lease,
        call: row,
      });
      const full = paid >= due;
      const fileName = `${full ? "quittance" : "recu"}-${String(row.period).slice(0, 7)}-${String(lease.tenant_name).replace(/\W+/g, "-")}.pdf`;
      const r = await sendReceipt({
        data: {
          companyId: ctx.company.id,
          callId: row.id,
          to: mailTo.trim(),
          fileName,
          full,
          pdf: toBase64(bytes),
        },
      });
      setMailMsg(`Envoyé à ${r.sentTo}.`);
    } catch (e) {
      setMailMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function relance() {
    if (!lease) return;
    try {
      await remind({ data: { companyId: ctx.company.id, callId: row.id } });
      await ctx.refresh();
    } catch (e) {
      setError(errMsg(e));
    }
  }
  const mailto = lease?.tenant_email
    ? `mailto:${encodeURIComponent(String(lease.tenant_email))}?subject=${encodeURIComponent(`Loyer ${String(row.period).slice(0, 7)} : rappel`)}&body=${encodeURIComponent(
        `Bonjour ${String(lease.tenant_name)},\n\nSauf erreur de notre part, il reste ${left.toLocaleString("fr-FR")} € à régler au titre de votre loyer du mois de ${new Date(`${String(row.period).slice(0, 7)}-01T12:00:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}. Merci de régulariser dans les meilleurs délais ; si le règlement est parti, merci de ne pas tenir compte de ce message.\n\nCordialement,\n${String(ctx.company.name ?? "")}`,
      )}`
    : "";
  return (
    <div className="flex items-center gap-1">
      {left > 0 && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setAmount(String(left));
            setError("");
            setOpen(true);
          }}
        >
          <HandCoins />
          Encaisser + reçu
        </Button>
      )}
      {left > 0 && mailto && (
        <Button
          asChild
          size="sm"
          variant="ghost"
          title="Écrire au locataire"
          onClick={() => void relance()}
        >
          <a href={mailto}>
            <Mail />
            Relancer
          </a>
        </Button>
      )}
      {paid > 0 && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => void receipt()}
          title="Télécharger en PDF"
        >
          <FileDown />
          {paid >= due ? "Quittance PDF" : "Reçu PDF"}
        </Button>
      )}
      {paid > 0 && (
        <Button
          size="sm"
          variant="outline"
          title="Envoyer le reçu au locataire par e-mail"
          onClick={() => {
            setMailTo(String(lease?.tenant_email ?? ""));
            setMailMsg("");
            setMailOpen(true);
          }}
        >
          <Mail />
          Envoyer par e-mail
        </Button>
      )}
      <Modal
        open={mailOpen}
        onOpenChange={setMailOpen}
        title="Envoyer le reçu par e-mail"
        description={`${String(lease?.tenant_name ?? "")} · ${paid >= due ? "quittance" : "reçu"} de ${String(row.period).slice(0, 7)} · ${eur(paid)} reçus`}
      >
        <div>
          <Label htmlFor="mail-to">Adresse e-mail du locataire</Label>
          <Input
            id="mail-to"
            type="email"
            value={mailTo}
            onChange={(e) => setMailTo(e.target.value)}
            className="mt-1"
          />
        </div>
        {mailMsg && (
          <p role="status" className="text-sm">
            {mailMsg}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setMailOpen(false)}>
            Fermer
          </Button>
          <Button onClick={() => void sendByMail()} disabled={busy || !mailTo.includes("@")}>
            {busy ? "Envoi…" : "Envoyer le PDF"}
          </Button>
        </div>
      </Modal>
      {!open && error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
      <Modal
        open={open}
        onOpenChange={setOpen}
        title="Encaisser un loyer"
        description={`${String(lease?.tenant_name ?? "")} · reste ${eur(left)} sur ${eur(due)}`}
        error={error}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="pay-amount">Montant reçu (€)</Label>
            <Input
              id="pay-amount"
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="pay-date">Reçu le</Label>
            <Input
              id="pay-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1"
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={withReceipt}
            onChange={(e) => setWithReceipt(e.target.checked)}
          />
          Générer le reçu (ou la quittance si tout est payé) en PDF
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Annuler
          </Button>
          <Button onClick={save} disabled={busy || !(Number(amount) > 0)}>
            {busy ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

/** Virements de loyer trouvés sur le relevé bancaire : un clic pour valider l'encaissement. */
function RentBankMatches({ ctx }: { ctx: RentalCtx }) {
  const list = useServerFn(listRentMatches),
    confirm = useServerFn(confirmRentMatch),
    qc = useQueryClient();
  const q = useQuery({
    queryKey: ["immo-rent-matches", ctx.company.id],
    queryFn: () => list({ data: { companyId: ctx.company.id } }),
  });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState("");
  const leaseOf = (id: string) => (ctx.refs["immo_leases"] ?? []).find((l) => l.id === id);
  async function act(transactionId: string, callId: string | null) {
    setBusy(transactionId);
    setError("");
    try {
      await confirm({ data: { companyId: ctx.company.id, transactionId, callId } });
      await qc.invalidateQueries({ queryKey: ["immo-rent-matches", ctx.company.id] });
      await ctx.refresh();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy("");
    }
  }
  const last = q.data?.lastImport ? new Date(q.data.lastImport) : null;
  const stale = !last || Date.now() - last.getTime() > 86_400_000;
  return (
    <div className="mb-4 rounded-lg border bg-card p-4">
      <h2 className="font-semibold">Rapprochement avec le relevé bancaire</h2>
      <p className={`mt-1 text-sm ${stale ? "text-amber-700" : "text-muted-foreground"}`}>
        {last
          ? `Dernier relevé déposé le ${last.toLocaleDateString("fr-FR")}.${stale ? " Déposez le relevé du jour pour repérer les loyers payés et éviter des relances inutiles." : ""}`
          : "Aucun relevé déposé : déposez votre relevé bancaire pour que les loyers payés soient repérés automatiquement."}
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {q.data?.proposals.length === 0 && last && (
        <p className="mt-2 text-sm text-muted-foreground">Aucun virement de loyer à valider.</p>
      )}
      <ul className="mt-3 space-y-2">
        {q.data?.proposals.map((p) => (
          <li key={p.transactionId} className="rounded-lg border p-3 text-sm">
            <p>
              <strong>{eur(p.amount)}</strong> le{" "}
              {new Date(`${p.bookedOn}T12:00:00`).toLocaleDateString("fr-FR")}
              <span className="block text-xs text-muted-foreground">{p.label}</span>
            </p>
            <p className="mt-1">
              → Loyer de <strong>{p.tenant || String(leaseOf(p.callId)?.tenant_name ?? "")}</strong>
              ,{" "}
              {new Date(`${p.period.slice(0, 7)}-01T12:00:00`).toLocaleDateString("fr-FR", {
                month: "long",
                year: "numeric",
              })}{" "}
              <span className={p.confidence === "forte" ? "text-green-700" : "text-amber-700"}>
                (correspondance {p.confidence})
              </span>
            </p>
            <div className="mt-2 flex gap-2">
              <Button
                size="sm"
                disabled={busy === p.transactionId}
                onClick={() => void act(p.transactionId, p.callId)}
              >
                Valider l'encaissement
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy === p.transactionId}
                onClick={() => void act(p.transactionId, null)}
              >
                Ce n'est pas un loyer
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Comptes rendus : choisir le propriétaire et le mois, puis générer le PDF. */
export function PayoutsHeader({ ctx }: { ctx: RentalCtx }) {
  const build = useServerFn(buildOwnerStatement);
  const owners = [
    ...new Set(
      (ctx.refs["immo_properties"] ?? []).map((p) => String(p.owner_name ?? "")).filter(Boolean),
    ),
  ].sort();
  const [owner, setOwner] = useState(""),
    [month, setMonth] = useState(today().slice(0, 7)),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  const chosen = owner || owners[0] || "";
  async function go() {
    setBusy(true);
    setMsg("");
    try {
      const st = await build({ data: { companyId: ctx.company.id, owner: chosen, month } });
      const bytes = await ownerStatementPdf({
        agency: agencyOf(ctx.company),
        owner: chosen,
        month,
        lines: st.lines,
        totals: st,
        comment: st.comment,
      });
      download(bytes, `compte-rendu-${month}-${chosen.replace(/\W+/g, "-")}.pdf`);
      await ctx.refresh();
      setMsg(`Compte rendu enregistré : ${eur(st.net)} à reverser.`);
    } catch (e) {
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
      <div>
        <Label htmlFor="po-owner">Propriétaire</Label>
        <select
          id="po-owner"
          className="native-select mt-1 w-56"
          value={chosen}
          onChange={(e) => setOwner(e.target.value)}
        >
          {owners.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </div>
      <div>
        <Label htmlFor="po-month">Mois</Label>
        <Input
          id="po-month"
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="mt-1 w-44"
        />
      </div>
      <Button onClick={go} disabled={busy || !chosen || !month}>
        <FileDown />
        {busy ? "Calcul…" : "Générer le compte rendu"}
      </Button>
      <p role="status" className="text-sm text-muted-foreground">
        {owners.length === 0
          ? "Ajoutez d'abord un bien géré avec son propriétaire."
          : msg ||
            "Loyers encaissés − honoraires de gestion − dépenses = montant à reverser. Régénérer le même mois met à jour le total."}
      </p>
    </div>
  );
}

export function PayoutActions({ ctx, row }: { ctx: RentalCtx; row: Row }) {
  const paidFn = useServerFn(markPayoutPaid),
    dictateFn = useServerFn(dictatePayoutNote);
  const [busy, setBusy] = useState(false),
    [working, setWorking] = useState(false),
    [error, setError] = useState("");
  const rec = useVoiceRecorder((audio) => {
    setWorking(true);
    setError("");
    void (async () => {
      try {
        await dictateFn({
          data: {
            companyId: ctx.company.id,
            payoutId: row.id,
            audio: await blobToBase64(audio),
            mime: (audio.type.split(";")[0] ?? "audio/webm") as "audio/webm",
          },
        });
        await ctx.refresh();
      } catch (e) {
        setError(errMsg(e));
      } finally {
        setWorking(false);
      }
    })();
  });
  async function paid() {
    setBusy(true);
    setError("");
    try {
      await paidFn({ data: { companyId: ctx.company.id, payoutId: row.id, paidOn: today() } });
      await ctx.refresh();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col items-end gap-1">
      {rec.recording ? (
        <Button size="sm" variant="destructive" onClick={rec.stop}>
          <Square />
          Terminer ({rec.seconds} s)
        </Button>
      ) : (
        <Button size="sm" variant="outline" onClick={() => void rec.start()} disabled={working}>
          <Mic />
          {working ? "Transcription…" : "Dicter un commentaire"}
        </Button>
      )}
      {row.paid_on ? (
        <span className="text-xs text-green-700">
          Reversé le {new Date(`${row.paid_on}T12:00:00`).toLocaleDateString("fr-FR")}
        </span>
      ) : (
        <Button size="sm" variant="outline" onClick={() => void paid()} disabled={busy}>
          Marquer reversé
        </Button>
      )}
      {(error || rec.error) && (
        <span className="text-xs text-destructive">{error || rec.error}</span>
      )}
    </div>
  );
}

/** Baux : révision IRL et restitution du dépôt de garantie. */
/** Biens gérés : invitation du propriétaire à son espace (mot de passe créé à la première ouverture, accès sans date de fin, révocable). */
export function PropertyOwnerActions({ ctx, row }: { ctx: RentalCtx; row: Row }) {
  const inviteFn = useServerFn(inviteOwner),
    listFn = useServerFn(listOwnerAccess),
    setFn = useServerFn(setOwnerAccess),
    confirmFn = useServerFn(confirmOwnerPayment),
    billGet = useServerFn(getOwnerBilling),
    billSave = useServerFn(saveOwnerBilling),
    connectFn = useServerFn(startOwnerStripeConnect),
    refreshStripe = useServerFn(refreshOwnerStripe);
  const owner = String(row.owner_name ?? "").trim();
  const [open, setOpen] = useState(false),
    [msg, setMsg] = useState(""),
    [link, setLink] = useState(""),
    [busy, setBusy] = useState(false),
    [access, setAccess] = useState<Awaited<ReturnType<typeof listOwnerAccess>>>([]),
    [bill, setBill] = useState<Awaited<ReturnType<typeof getOwnerBilling>> | null>(null),
    [payUrl, setPayUrl] = useState(""),
    [price, setPrice] = useState("49");
  const reload = async () => {
    try {
      const b = await billGet({ data: { companyId: ctx.company.id } });
      setBill(b);
      setPayUrl(b.paymentUrl);
      setPrice(String(b.priceCents / 100).replace(".", ","));
    } catch {
      setBill(null);
    }
    try {
      setAccess(await listFn({ data: { companyId: ctx.company.id, ownerName: owner } }));
    } catch {
      setAccess([]);
    }
  };
  async function invite(send: boolean) {
    setBusy(true);
    setMsg("");
    try {
      const r = await inviteFn({
        data: { companyId: ctx.company.id, ownerName: owner, origin: window.location.origin, send },
      });
      setLink(r.link);
      if (send)
        setMsg(
          r.emailed
            ? `Invitation envoyée à ${r.email}.`
            : "L'envoi automatique n'a pas abouti : utilisez « Ouvrir dans ma messagerie » ou « Copier le lien » ci-dessous.",
        );
      else {
        try {
          await navigator.clipboard.writeText(r.link);
          setMsg("Lien copié : collez-le dans un SMS ou WhatsApp.");
        } catch {
          setMsg("Copie impossible : sélectionnez le lien ci-dessous.");
        }
      }
    } catch (e) {
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function connectStripe() {
    setMsg("");
    try {
      const r = await connectFn({
        data: { companyId: ctx.company.id, origin: window.location.origin },
      });
      window.location.assign(r.url);
    } catch (e) {
      setMsg(errMsg(e));
    }
  }
  async function checkStripe() {
    try {
      const r = await refreshStripe({ data: { companyId: ctx.company.id } });
      setMsg(
        r.online
          ? "Compte Stripe actif : les paiements s'ouvrent automatiquement."
          : "Compte Stripe pas encore actif : terminez son ouverture.",
      );
      await reload();
    } catch (e) {
      setMsg(errMsg(e));
    }
  }
  async function saveBilling() {
    setMsg("");
    try {
      await billSave({
        data: {
          companyId: ctx.company.id,
          paymentUrl: payUrl.trim(),
          priceCents: Math.round(Number(price.replace(",", ".")) * 100) || 0,
        },
      });
      setMsg("Tarif et lien de paiement enregistrés.");
      await reload();
    } catch (e) {
      setMsg(errMsg(e));
    }
  }
  async function confirmPaid(userId: string) {
    try {
      await confirmFn({ data: { companyId: ctx.company.id, ownerName: owner, userId } });
      await reload();
    } catch (e) {
      setMsg(errMsg(e));
    }
  }
  async function toggle(userId: string, revoked: boolean) {
    try {
      await setFn({ data: { companyId: ctx.company.id, ownerName: owner, userId, revoked } });
      await reload();
    } catch (e) {
      setMsg(errMsg(e));
    }
  }
  if (!owner) return null;
  const email = String(row.owner_email ?? "");
  const mailto = link
    ? `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent("Accédez à votre espace propriétaire")}&body=${encodeURIComponent(`Bonjour ${owner},\n\nVoici le lien pour créer votre mot de passe et accéder à votre espace propriétaire (valable 7 jours pour la création du mot de passe) :\n${link}\n`)}`
    : "";
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setLink("");
          setMsg("");
          setOpen(true);
          void reload();
        }}
      >
        <Mail />
        Espace propriétaire
      </Button>
      <Modal
        open={open}
        onOpenChange={(o) => !o && setOpen(false)}
        title="Inviter à l'espace propriétaire"
        description={`${owner} · ${email || "e-mail non renseigné (à saisir dans la fiche du bien)"}`}
      >
        <p className="text-sm text-muted-foreground">
          Le propriétaire crée son mot de passe en ouvrant le lien, puis règle son accès directement
          à votre agence avant de voir ses données. Vous confirmez l'encaissement ci-dessous.
        </p>
        <div className="space-y-2 rounded-lg border p-3 text-sm">
          <p className="font-medium">Tarif et lien de paiement de l'agence</p>
          <Label htmlFor="own-price">Prix annuel TTC (€) — 0 = accès gratuit</Label>
          <Input
            id="own-price"
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
          <Label htmlFor="own-url">Votre lien de paiement (https://…)</Label>
          <Input
            id="own-url"
            type="url"
            placeholder="https://buy.stripe.com/…"
            value={payUrl}
            onChange={(e) => setPayUrl(e.target.value)}
          />
          <Button size="sm" onClick={() => void saveBilling()}>
            Enregistrer le tarif
          </Button>
          <div className="border-t pt-2">
            <p className="font-medium">Paiement en ligne automatique</p>
            <p className="text-xs text-muted-foreground">
              {bill?.online
                ? "Actif : le propriétaire paie par carte, l'argent arrive sur votre compte Stripe et son accès s'ouvre tout seul."
                : "Reliez votre compte Stripe : le propriétaire paie par carte, l'argent arrive directement chez vous et son accès s'ouvre sans que vous ayez à confirmer."}
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => void connectStripe()}>
                {bill?.stripeAccount ? "Compléter mon compte Stripe" : "Relier mon compte Stripe"}
              </Button>
              {bill?.stripeAccount && !bill.online && (
                <Button size="sm" variant="outline" onClick={() => void checkStripe()}>
                  Vérifier l'état
                </Button>
              )}
            </div>
          </div>
          {bill && (
            <p className="text-xs text-muted-foreground">
              {bill.activeProfiles} profil(s) propriétaire actif(s) · coût LENK OS estimé{" "}
              {eur(bill.monthlyCostCents / 100)} / mois.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => void invite(true)}>
            <Mail />
            Envoyer par e-mail
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => void invite(false)}>
            Copier le lien
          </Button>
          {mailto && (
            <Button asChild variant="outline">
              <a href={mailto}>Ouvrir dans ma messagerie</a>
            </Button>
          )}
        </div>
        {msg && (
          <p role="status" className="text-sm">
            {msg}
          </p>
        )}
        {link && <p className="break-all rounded bg-muted px-2 py-1 text-xs">{link}</p>}
        {access.length > 0 && (
          <div className="space-y-1 border-t pt-3 text-sm">
            <p className="font-medium">Accès existants</p>
            {access.map((a) => (
              <div key={a.userId} className="flex items-center justify-between gap-2">
                <span>
                  {a.email || "compte"}{" "}
                  {a.revokedAt ? (
                    <em className="text-muted-foreground">(coupé)</em>
                  ) : a.paidUntil && new Date(a.paidUntil) > new Date() ? (
                    <em className="text-green-700">
                      (payé jusqu'au {new Date(a.paidUntil).toLocaleDateString("fr-FR")})
                    </em>
                  ) : (
                    <em className="text-amber-700">
                      ({a.claimed ? "dit avoir payé" : "à régler"})
                    </em>
                  )}
                </span>
                <Button size="sm" onClick={() => void confirmPaid(a.userId)}>
                  Paiement reçu
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void toggle(a.userId, !a.revokedAt)}
                >
                  {a.revokedAt ? "Rétablir" : "Couper l'accès"}
                </Button>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </>
  );
}

export function LeaseActions({ ctx, row }: { ctx: RentalCtx; row: Row }) {
  const revise = useServerFn(applyRentRevision),
    giveBack = useServerFn(returnDeposit),
    regul = useServerFn(regularizeCharges),
    inviteFn = useServerFn(inviteTenant);
  const [inviteOpen, setInviteOpen] = useState(false),
    [inviteMsg, setInviteMsg] = useState(""),
    [inviteLink, setInviteLink] = useState(""),
    [inviteBusy, setInviteBusy] = useState(false);
  async function invite(send: boolean) {
    setInviteBusy(true);
    setInviteMsg("");
    try {
      const r = await inviteFn({
        data: { companyId: ctx.company.id, leaseId: row.id, origin: window.location.origin, send },
      });
      setInviteLink(r.link);
      if (send)
        setInviteMsg(
          r.emailed
            ? `Invitation envoyée à ${r.email}.`
            : "L'envoi automatique n'a pas abouti : utilisez « Ouvrir dans ma messagerie » ou « Copier le lien » ci-dessous.",
        );
      else {
        try {
          await navigator.clipboard.writeText(r.link);
          setInviteMsg("Lien copié : collez-le dans un SMS ou WhatsApp.");
        } catch {
          setInviteMsg("Copie impossible : sélectionnez le lien ci-dessous.");
        }
      }
    } catch (e) {
      setInviteMsg(e instanceof Error ? e.message : "Invitation impossible");
    } finally {
      setInviteBusy(false);
    }
  }
  const mailto = inviteLink
    ? `mailto:${encodeURIComponent(String(row.tenant_email ?? ""))}?subject=${encodeURIComponent("Accédez à votre espace locataire")}&body=${encodeURIComponent(`Bonjour ${String(row.tenant_name ?? "")},\n\nVoici le lien pour créer votre mot de passe et accéder à votre espace locataire (valable 7 jours) :\n${inviteLink}\n`)}`
    : "";
  const [mode, setMode] = useState<"" | "irl" | "depot" | "charges">(""),
    [year, setYear] = useState(String(new Date().getFullYear() - 1)),
    [actual, setActual] = useState(""),
    [result, setResult] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [idx, setIdx] = useState(""),
    [quarter, setQuarter] = useState(String(row.irl_quarter ?? "")),
    [retained, setRetained] = useState("0"),
    [reason, setReason] = useState(""),
    [date, setDate] = useState(today());
  const rent = num(row.rent_hc),
    refIdx = num(row.irl_value);
  const preview = refIdx > 0 && Number(idx) > 0 ? revisedRent(rent, refIdx, Number(idx)) : null;
  const inspections = (ctx.refs["immo_inspections"] ?? []).filter(
    (i) => i.lease_id === row.id && i.kind === "Sortie",
  );
  const conforming = inspections.length ? Boolean(inspections[0]!.conforming) : true;
  async function run() {
    setBusy(true);
    setError("");
    try {
      if (mode === "irl")
        await revise({
          data: {
            companyId: ctx.company.id,
            leaseId: row.id,
            newIndex: Number(idx),
            newQuarter: quarter,
          },
        });
      else if (mode === "charges") {
        const r = await regul({
          data: {
            companyId: ctx.company.id,
            leaseId: row.id,
            year: Number(year),
            actual: Number(actual),
          },
        });
        setResult(
          r.balance > 0
            ? `Provisions appelées ${eur(r.provisions)} : complément de ${eur(r.balance)} ajouté à l'appel de loyer en cours.`
            : r.balance < 0
              ? `Provisions appelées ${eur(r.provisions)} : ${eur(-r.balance)} à rembourser au locataire (ou à déduire du prochain loyer).`
              : "Les provisions correspondent exactement aux charges réelles.",
        );
        await ctx.refresh();
        return;
      } else
        await giveBack({
          data: {
            companyId: ctx.company.id,
            leaseId: row.id,
            retained: Number(retained) || 0,
            reason,
            returnedOn: date,
          },
        });
      await ctx.refresh();
      setMode("");
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  const finished = row.status === "Terminé";
  return (
    <div className="flex items-center gap-1">
      <LeaseDocuments ctx={ctx} row={row} />
      {!finished && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setInviteLink("");
            setInviteMsg("");
            setInviteOpen(true);
          }}
        >
          <Mail />
          Espace locataire
        </Button>
      )}
      <Modal
        open={inviteOpen}
        onOpenChange={(o) => !o && setInviteOpen(false)}
        title="Inviter à l'espace locataire"
        description={`${String(row.tenant_name ?? "")} · ${String(row.tenant_email ?? "") || "e-mail non renseigné"}`}
      >
        <div className="flex flex-wrap gap-2">
          <Button disabled={inviteBusy} onClick={() => void invite(true)}>
            <Mail />
            Envoyer par e-mail
          </Button>
          <Button variant="outline" disabled={inviteBusy} onClick={() => void invite(false)}>
            Copier le lien
          </Button>
          {mailto && (
            <Button asChild variant="outline">
              <a href={mailto}>Ouvrir dans ma messagerie</a>
            </Button>
          )}
        </div>
        {inviteMsg && (
          <p role="status" className="text-sm">
            {inviteMsg}
          </p>
        )}
        {inviteLink && <p className="break-all rounded bg-muted px-2 py-1 text-xs">{inviteLink}</p>}
      </Modal>
      {!finished && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setError("");
            setMode("irl");
          }}
        >
          <Percent />
          Réviser
        </Button>
      )}
      {!finished && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setError("");
            setResult("");
            setMode("charges");
          }}
        >
          <Calculator />
          Charges
        </Button>
      )}
      {finished && !row.deposit_returned_on && num(row.deposit) > 0 && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setError("");
            setMode("depot");
          }}
        >
          <Undo2 />
          Restituer le dépôt
        </Button>
      )}
      <Modal
        open={mode !== ""}
        onOpenChange={(o) => !o && setMode("")}
        title={
          mode === "irl"
            ? "Révision annuelle du loyer"
            : mode === "charges"
              ? "Régularisation annuelle des charges"
              : "Restitution du dépôt de garantie"
        }
        description={
          mode === "charges"
            ? "Comparez les provisions appelées sur l'année aux charges réelles (justificatifs à tenir à disposition du locataire)."
            : mode === "irl"
              ? `Loyer actuel ${eur(rent)} · IRL de référence ${refIdx || "non renseigné"} ${String(row.irl_quarter ?? "")}`
              : `Dépôt de ${eur(num(row.deposit))}. Délai légal : ${row.exit_on ? new Date(`${depositDeadline(String(row.exit_on), conforming)}T12:00:00`).toLocaleDateString("fr-FR") : "1 à 2 mois après la remise des clés"}.`
        }
        error={error}
      >
        {mode === "charges" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="rg-year">Année</Label>
              <Input
                id="rg-year"
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="rg-actual">Charges réelles de l'année (€)</Label>
              <Input
                id="rg-actual"
                type="number"
                step="0.01"
                min="0"
                value={actual}
                onChange={(e) => setActual(e.target.value)}
                className="mt-1"
              />
            </div>
            {result && (
              <p role="status" className="text-sm font-medium sm:col-span-2">
                {result}
              </p>
            )}
          </div>
        ) : mode === "irl" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="irl-idx">Nouvel IRL (même trimestre, un an après)</Label>
              <Input
                id="irl-idx"
                type="number"
                step="0.01"
                value={idx}
                onChange={(e) => setIdx(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="irl-q">Trimestre</Label>
              <Input
                id="irl-q"
                value={quarter}
                onChange={(e) => setQuarter(e.target.value)}
                className="mt-1"
                placeholder="T2 2027"
              />
            </div>
            <p className="text-sm sm:col-span-2">
              {preview !== null
                ? `Nouveau loyer hors charges : ${eur(preview)} (${preview >= rent ? "+" : ""}${eur(preview - rent)}).`
                : "Saisissez l'indice publié par l'Insee pour calculer le nouveau loyer."}
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="dep-ret">Retenues justifiées (€)</Label>
              <Input
                id="dep-ret"
                type="number"
                step="0.01"
                min="0"
                value={retained}
                onChange={(e) => setRetained(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="dep-date">Restitué le</Label>
              <Input
                id="dep-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="dep-reason">Motif des retenues (justificatifs à joindre)</Label>
              <Input
                id="dep-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="mt-1"
              />
            </div>
            <p className="text-sm sm:col-span-2">
              À rendre au locataire : {eur(num(row.deposit) - (Number(retained) || 0))}.
            </p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setMode("")}>
            Annuler
          </Button>
          <Button
            onClick={run}
            disabled={
              busy ||
              (mode === "irl" && !(Number(idx) > 0)) ||
              (mode === "charges" && (!(Number(year) > 1999) || actual === "" || Boolean(result)))
            }
          >
            {busy ? "Enregistrement…" : "Valider"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

/** États des lieux : signature du locataire à l'écran, puis verrouillage. */
function InspectionSign({ ctx, row }: { ctx: RentalCtx; row: Row }) {
  const sign = useServerFn(signInspection),
    sendCode = useServerFn(sendInspectionCode),
    qc = useQueryClient();
  const [open, setOpen] = useState(false),
    [png, setPng] = useState(""),
    [ok, setOk] = useState(false),
    [code, setCode] = useState(""),
    [sentTo, setSentTo] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [padKey, setPadKey] = useState(0);
  // La signature (et sa date) est affichée une seule fois, dans la colonne « Signature ».
  if (row.signed_on) return null;
  const lease = (ctx.refs["immo_leases"] ?? []).find((l) => l.id === row.lease_id);
  async function send() {
    setBusy(true);
    setError("");
    try {
      const r = await sendCode({ data: { companyId: ctx.company.id, inspectionId: row.id } });
      setSentTo(r.sentTo);
      setCode("");
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function go() {
    setBusy(true);
    setError("");
    try {
      await sign({
        data: { companyId: ctx.company.id, inspectionId: row.id, png, code, consent: true },
      });
      await ctx.refresh();
      await qc.invalidateQueries({ queryKey: ["immo", ctx.company.id] });
      setOpen(false);
      setPng("");
      setOk(false);
      setCode("");
      setSentTo("");
      setPadKey((k) => k + 1);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button
        size="sm"
        onClick={() => {
          setError("");
          setSentTo("");
          setOpen(true);
        }}
      >
        <PenLine />
        Signer
      </Button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={`Signer l'état des lieux ${String(row.kind ?? "").toLowerCase()}`}
        description="Le locataire reçoit un code par e-mail, le saisit puis signe à l'écran. Une fois signé, l'état des lieux ne peut plus être modifié ni supprimé."
        error={error}
      >
        <p className="text-sm">
          Locataire : <strong>{String(lease?.tenant_name ?? "")}</strong>
          {lease?.tenant_email
            ? ` · ${String(lease.tenant_email)}`
            : " · e-mail manquant sur le bail"}
        </p>
        {!sentTo ? (
          <Button onClick={() => void send()} disabled={busy || !lease?.tenant_email}>
            {busy ? "Envoi…" : "Envoyer le code au locataire"}
          </Button>
        ) : (
          <>
            <p role="status" className="text-sm">
              Code envoyé à {sentTo} (valable 10 minutes).{" "}
              <button
                type="button"
                className="underline"
                onClick={() => void send()}
                disabled={busy}
              >
                Renvoyer
              </button>
            </p>
            <div>
              <Label htmlFor="edl-code">Code reçu par le locataire (6 chiffres)</Label>
              <Input
                id="edl-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                className="mt-1 w-40 text-center text-lg tracking-widest"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
            </div>
            <SignaturePad key={padKey} onChange={setPng} />
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={ok}
                onChange={(e) => setOk(e.target.checked)}
              />
              Le locataire confirme avoir pris connaissance de l'état des lieux et de ses photos, et
              l'accepte.
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpen(false)}>
                Annuler
              </Button>
              <Button onClick={go} disabled={busy || !png || !ok || code.length !== 6}>
                {busy ? "Vérification…" : "Signer"}
              </Button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}

const KIND_LABEL: Record<string, string> = {
  quittance: "Quittance",
  recu: "Reçu",
  bail_modele: "Bail (modèle)",
  bail_signe: "Bail signé",
  edl_modele: "État des lieux (modèle)",
  edl_signe: "État des lieux signé",
  courrier: "Courrier",
};

/** Documents d'un bail : historique des quittances et reçus, modèle de bail prérempli, copie du bail signé. */
function LeaseDocuments({ ctx, row }: { ctx: RentalCtx; row: Row }) {
  const list = useServerFn(listImmoDocuments),
    save = useServerFn(saveImmoDocument),
    link = useServerFn(getImmoDocumentUrl),
    qc = useQueryClient();
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [extra, setExtra] = useState(""),
    [due, setDue] = useState(0),
    [depart, setDepart] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const docs = useQuery({
    queryKey: ["immo-docs", ctx.company.id, row.id],
    queryFn: () => list({ data: { companyId: ctx.company.id, leaseId: row.id } }),
    enabled: open,
  });
  const property = (ctx.refs["immo_properties"] ?? []).find((p) => p.id === row.property_id);
  const refresh = () => qc.invalidateQueries({ queryKey: ["immo-docs", ctx.company.id, row.id] });
  const name = String(row.tenant_name ?? "locataire").replace(/\W+/g, "-");
  async function model() {
    if (!property) return setError("Bien introuvable.");
    setBusy(true);
    setError("");
    try {
      const bytes = await leaseContractPdf({ agency: agencyOf(ctx.company), property, lease: row });
      download(bytes, `bail-${name}.pdf`);
      await save({
        data: {
          companyId: ctx.company.id,
          leaseId: row.id,
          kind: "bail_modele",
          label: `Bail prérempli · ${String(row.tenant_name)}`,
          pdf: toBase64(bytes),
        },
      });
      await refresh();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  const sendCode = useServerFn(sendLeaseCode),
    signIt = useServerFn(signLease);
  const [signing, setSigning] = useState(false),
    [sentTo, setSentTo] = useState(""),
    [code, setCode] = useState(""),
    [png, setPng] = useState(""),
    [agree, setAgree] = useState(false);
  async function sendSignCode() {
    setBusy(true);
    setError("");
    try {
      const r = await sendCode({ data: { companyId: ctx.company.id, leaseId: row.id } });
      setSentTo(r.sentTo);
      setCode("");
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function signLeaseNow() {
    if (!property) return setError("Bien introuvable.");
    setBusy(true);
    setError("");
    try {
      const r = await signIt({
        data: { companyId: ctx.company.id, leaseId: row.id, png, code, consent: true },
      });
      const bytes = await leaseContractPdf({
        agency: agencyOf(ctx.company),
        property,
        lease: row,
        signature: { png, signedOn: r.signedOn, sentTo: r.sentTo },
      });
      await save({
        data: {
          companyId: ctx.company.id,
          leaseId: row.id,
          kind: "bail_signe",
          label: `Bail signé électroniquement · ${String(row.tenant_name)}`,
          pdf: toBase64(bytes),
        },
      });
      download(bytes, `bail-signe-${name}.pdf`);
      await ctx.refresh();
      await refresh();
      setSigning(false);
      setSentTo("");
      setPng("");
      setAgree(false);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function letter(kind: LetterKind) {
    if (!property) return setError("Bien introuvable.");
    setBusy(true);
    setError("");
    try {
      const meta = LETTERS.find((x) => x.kind === kind);
      const bytes = await letterPdf(kind, {
        agency: agencyOf(ctx.company),
        property,
        lease: row,
        ...(kind === "mise_en_demeure" && due > 0 ? { due } : {}),
        ...(extra.trim() ? { extra: extra.trim() } : {}),
        ...(depart ? { date: depart } : {}),
      });
      download(bytes, `${kind}-${name}.pdf`);
      await save({
        data: {
          companyId: ctx.company.id,
          leaseId: row.id,
          kind: "courrier",
          label: `${meta?.label ?? "Courrier"} · ${String(row.tenant_name)}`,
          pdf: toBase64(bytes),
        },
      });
      await refresh();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function upload(f: File) {
    setBusy(true);
    setError("");
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      await save({
        data: {
          companyId: ctx.company.id,
          leaseId: row.id,
          kind: "bail_signe",
          label: `Bail signé · ${String(row.tenant_name)}`,
          pdf: toBase64(bytes),
        },
      });
      await refresh();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }
  async function openDoc(id: string) {
    try {
      const r = await link({ data: { companyId: ctx.company.id, id } });
      window.open(r.url, "_blank", "noopener");
    } catch (e) {
      setError(errMsg(e));
    }
  }
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <FolderOpen />
        Documents
      </Button>
      <Modal
        open={open}
        onOpenChange={setOpen}
        title={`Documents · ${String(row.tenant_name ?? "")}`}
        description="Bail prérempli à télécharger, copie du bail signé et historique des quittances et reçus (conservés en lieu sûr)."
        error={error}
      >
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void model()} disabled={busy}>
            <FileDown />
            Télécharger le bail prérempli
          </Button>
          <Button variant="outline" onClick={() => file.current?.click()} disabled={busy}>
            <Upload />
            Ajouter le bail signé (PDF)
          </Button>
          <input
            ref={file}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])}
          />
          {row.signed_on ? (
            <span className="self-center text-sm text-muted-foreground">
              Bail signé le {new Date(String(row.signed_on)).toLocaleDateString("fr-FR")}
            </span>
          ) : (
            <Button variant="outline" onClick={() => setSigning((v) => !v)} disabled={busy}>
              <PenLine />
              Faire signer par code e-mail
            </Button>
          )}
        </div>
        {signing && !row.signed_on && (
          <div className="space-y-3 rounded-lg border p-3">
            <p className="text-sm">
              Locataire : <strong>{String(row.tenant_name ?? "")}</strong>
              {row.tenant_email
                ? ` · ${String(row.tenant_email)}`
                : " · e-mail manquant sur le bail"}
            </p>
            <p className="text-xs text-muted-foreground">
              Le locataire relit d'abord le bail prérempli, puis reçoit un code par e-mail et signe
              à l'écran. Le bail signé est archivé automatiquement.
            </p>
            {!sentTo ? (
              <Button onClick={() => void sendSignCode()} disabled={busy || !row.tenant_email}>
                {busy ? "Envoi…" : "Envoyer le code au locataire"}
              </Button>
            ) : (
              <>
                <p role="status" className="text-sm">
                  Code envoyé à {sentTo} (valable 10 minutes).{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => void sendSignCode()}
                    disabled={busy}
                  >
                    Renvoyer
                  </button>
                </p>
                <div>
                  <Label htmlFor="bail-code">Code reçu (6 chiffres)</Label>
                  <Input
                    id="bail-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    className="mt-1 w-40 text-center text-lg tracking-widest"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  />
                </div>
                <SignaturePad onChange={setPng} />
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={agree}
                    onChange={(e) => setAgree(e.target.checked)}
                  />
                  Le locataire a lu le bail et accepte de le signer électroniquement.
                </label>
                <Button
                  onClick={() => void signLeaseNow()}
                  disabled={busy || code.length !== 6 || !png || !agree}
                >
                  {busy ? "Signature…" : "Signer le bail"}
                </Button>
              </>
            )}
          </div>
        )}
        <div className="space-y-2 rounded-lg border p-3">
          <p className="text-sm font-medium">Courriers prêts à envoyer</p>
          <div className="grid gap-2 sm:grid-cols-3">
            <div>
              <Label htmlFor="ltr-extra">Précision (motif, objet, période…)</Label>
              <Input id="ltr-extra" value={extra} onChange={(e) => setExtra(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="ltr-due">Montant dû (mise en demeure)</Label>
              <Input
                id="ltr-due"
                type="number"
                min={0}
                step="0.01"
                value={due || ""}
                onChange={(e) => setDue(Number(e.target.value) || 0)}
              />
            </div>
            <div>
              <Label htmlFor="ltr-date">Date de départ (congé locataire)</Label>
              <Input
                id="ltr-date"
                type="date"
                value={depart}
                onChange={(e) => setDepart(e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {LETTERS.map((x) => (
              <Button
                key={x.kind}
                size="sm"
                variant="outline"
                title={x.hint}
                disabled={busy}
                onClick={() => void letter(x.kind)}
              >
                <FileDown />
                {x.label}
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Modèles à relire et adapter : ils ne constituent pas un avis juridique.
          </p>
        </div>
        <ul className="max-h-72 space-y-2 overflow-y-auto text-sm">
          {docs.isPending && <li role="status">Chargement…</li>}
          {docs.data?.length === 0 && (
            <li className="text-muted-foreground">
              Aucun document pour l'instant. Les quittances et reçus téléchargés s'ajoutent ici.
            </li>
          )}
          {docs.data?.map((d) => (
            <li
              key={d.id}
              className="flex items-center justify-between gap-2 rounded-lg border p-2"
            >
              <span>
                <strong>{KIND_LABEL[d.kind] ?? d.kind}</strong> · {d.label}
                <span className="block text-xs text-muted-foreground">
                  {new Date(d.created_at).toLocaleDateString("fr-FR")}
                  {d.amount !== null ? ` · ${eur(Number(d.amount))}` : ""}
                </span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => void openDoc(d.id)}>
                <FileDown />
                Ouvrir
              </Button>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  );
}

/** Vue « Par locataire » : tous les loyers d'une même personne regroupés dans une fenêtre. */
export function TenantRentSummary({ ctx, rows }: { ctx: RentalCtx; rows: Row[] }) {
  const [open, setOpen] = useState(false),
    [leaseId, setLeaseId] = useState("");
  const t = today();
  const leases = ctx.refs["immo_leases"] ?? [];
  const groups = leases
    .map((l) => {
      const calls = rows
        .filter((r) => r.lease_id === l.id)
        .sort((a, b) => String(b.period).localeCompare(String(a.period)));
      const left = calls.reduce(
        (s, c) => s + Math.max(0, num(c.amount_due) - num(c.amount_paid)),
        0,
      );
      const late = calls.some((c) => callStatus(c, l.payment_day, t) === "En retard");
      return { lease: l, calls, left: Math.round(left * 100) / 100, late };
    })
    .filter((g) => g.calls.length > 0)
    .sort((a, b) => Number(b.late) - Number(a.late) || b.left - a.left);
  const current = groups.find((g) => String(g.lease.id) === leaseId);
  const property = (id: unknown) => (ctx.refs["immo_properties"] ?? []).find((p) => p.id === id);
  return (
    <div className="mb-4">
      <ul className="grid gap-2">
        {groups.map((g) => (
          <li key={String(g.lease.id)}>
            <button
              type="button"
              onClick={() => {
                setLeaseId(String(g.lease.id));
                setOpen(true);
              }}
              className="flex w-full items-center justify-between gap-3 rounded-lg border bg-card p-3 text-left hover:bg-muted"
            >
              <span>
                <span className="block font-medium">{String(g.lease.tenant_name)}</span>
                <span className="text-xs text-muted-foreground">
                  {g.calls.length} loyer{g.calls.length > 1 ? "s" : ""}
                </span>
              </span>
              <span
                className={`text-sm font-medium ${g.late ? "text-destructive" : g.left > 0 ? "text-warning" : "text-success"}`}
              >
                {g.late ? `En retard · ${eur(g.left)}` : g.left > 0 ? eur(g.left) : "À jour"}
              </span>
            </button>
          </li>
        ))}
        {groups.length === 0 && (
          <li className="text-sm text-muted-foreground">Aucun loyer pour le moment.</li>
        )}
      </ul>
      <Dialog open={open && Boolean(current)} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{String(current?.lease.tenant_name ?? "")}</DialogTitle>
            <DialogDescription>
              {current
                ? `${String(property(current.lease.property_id)?.["name"] ?? property(current.lease.property_id)?.["address"] ?? "")} · paiement prévu le ${String(current.lease.payment_day ?? 5)} du mois · reste dû ${eur(current.left)}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          {current && (
            <>
              <ul className="grid gap-2">
                {current.calls.map((c) => {
                  const st = callStatus(c, current.lease.payment_day, t);
                  return (
                    <li key={String(c.id)} className="rounded-lg border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">
                          {new Date(
                            `${String(c.period).slice(0, 7)}-01T12:00:00`,
                          ).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}
                        </span>
                        <span
                          className={`text-xs font-medium ${st === "En retard" ? "text-destructive" : st === "Payé" ? "text-success" : "text-warning"}`}
                        >
                          {st}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Appelé {eur(num(c.amount_due))} · reçu {eur(num(c.amount_paid))}
                        {c.paid_on
                          ? ` · dernier paiement le ${String(c.paid_on).slice(0, 10)}`
                          : ""}
                      </p>
                      <div className="mt-2">
                        <RentCallActions ctx={ctx} row={c} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Boutons d'un état des lieux : PDF prérempli à télécharger, exemplaire signé à redéposer, signature à l'écran. */
export function InspectionActions({ ctx, row }: { ctx: RentalCtx; row: Row }) {
  const save = useServerFn(saveImmoDocument),
    list = useServerFn(listImmoDocuments),
    link = useServerFn(getImmoDocumentUrl),
    qc = useQueryClient();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const leaseId = String(row.lease_id ?? "");
  const lease = (ctx.refs["immo_leases"] ?? []).find((l) => l.id === row.lease_id);
  const property = (ctx.refs["immo_properties"] ?? []).find((p) => p.id === lease?.property_id);
  const docs = useQuery({
    queryKey: ["immo-docs", ctx.company.id, leaseId],
    queryFn: () => list({ data: { companyId: ctx.company.id, leaseId } }),
    enabled: Boolean(leaseId),
  });
  const signedDoc = docs.data?.find((d) => d.kind === "edl_signe" && d.inspection_id === row.id);
  const kind = row.kind === "Sortie" ? "Sortie" : "Entrée";
  const name = String(lease?.tenant_name ?? "locataire").replace(/\W+/g, "-");
  const refresh = () => qc.invalidateQueries({ queryKey: ["immo-docs", ctx.company.id, leaseId] });
  async function model() {
    if (!lease || !property) return setError("Bail ou bien introuvable.");
    setBusy(true);
    setError("");
    try {
      const filled = await loadEdlFilled(ctx.company.id, row.id).catch(() => undefined);
      const bytes = await inspectionPdf({
        agency: agencyOf(ctx.company),
        property,
        lease,
        kind,
        inspection: row,
        ...(filled ? { filled } : {}),
      });
      download(bytes, `etat-des-lieux-${kind.toLowerCase()}-${name}.pdf`);
      await save({
        data: {
          companyId: ctx.company.id,
          leaseId,
          inspectionId: row.id,
          kind: "edl_modele",
          label: `État des lieux ${kind.toLowerCase()} prérempli · ${String(lease.tenant_name)}`,
          pdf: toBase64(bytes),
        },
      }).catch(() => undefined);
      await refresh();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function upload(f: File) {
    setBusy(true);
    setError("");
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      await save({
        data: {
          companyId: ctx.company.id,
          leaseId,
          inspectionId: row.id,
          kind: "edl_signe",
          label: `État des lieux ${kind.toLowerCase()} signé · ${String(lease?.tenant_name ?? "")}`,
          pdf: toBase64(bytes),
        },
      });
      await refresh();
      await ctx.refresh();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }
  async function openSigned() {
    if (!signedDoc) return;
    try {
      const r = await link({ data: { companyId: ctx.company.id, id: signedDoc.id } });
      window.open(r.url, "_blank", "noopener");
    } catch (e) {
      setError(errMsg(e));
    }
  }
  return (
    <div className="flex min-w-44 flex-col items-start gap-1">
      <EdlRoomsDialog companyId={ctx.company.id} row={row} {...(property ? { property } : {})} />
      <Button size="sm" variant="outline" onClick={() => void model()} disabled={busy}>
        <FileDown />
        PDF prérempli
      </Button>
      {signedDoc ? (
        <Button size="sm" variant="outline" onClick={() => void openSigned()}>
          <FolderOpen />
          Voir le signé
        </Button>
      ) : (
        <Button size="sm" variant="outline" onClick={() => file.current?.click()} disabled={busy}>
          <Upload />
          Déposer le signé
        </Button>
      )}
      <input
        ref={file}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])}
      />
      <InspectionSign ctx={ctx} row={row} />
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}

/** En-tête de la page États des lieux : modèle prérempli sans avoir à créer l'état des lieux avant. */
export function InspectionTemplateHeader({ ctx }: { ctx: RentalCtx }) {
  const leases = (ctx.refs["immo_leases"] ?? []).filter((l) => l.status !== "Terminé");
  const [leaseId, setLeaseId] = useState(""),
    [kind, setKind] = useState<"Entrée" | "Sortie">("Entrée"),
    [error, setError] = useState("");
  async function go() {
    const lease = leases.find((l) => l.id === leaseId);
    const property = (ctx.refs["immo_properties"] ?? []).find((p) => p.id === lease?.property_id);
    if (!lease || !property) return setError("Choisissez un bail.");
    setError("");
    try {
      const bytes = await inspectionPdf({ agency: agencyOf(ctx.company), property, lease, kind });
      download(
        bytes,
        `etat-des-lieux-${kind.toLowerCase()}-${String(lease.tenant_name).replace(/\W+/g, "-")}.pdf`,
      );
    } catch (e) {
      setError(errMsg(e));
    }
  }
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
      <div>
        <Label htmlFor="edl-lease">Modèle prérempli à télécharger</Label>
        <select
          id="edl-lease"
          className="native-select mt-1 w-64"
          value={leaseId}
          onChange={(e) => setLeaseId(e.target.value)}
        >
          <option value="">Choisir un bail…</option>
          {leases.map((l) => (
            <option key={String(l.id)} value={String(l.id)}>
              {String(l.tenant_name)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <Label htmlFor="edl-kind">Type</Label>
        <select
          id="edl-kind"
          className="native-select mt-1 w-32"
          value={kind}
          onChange={(e) => setKind(e.target.value === "Sortie" ? "Sortie" : "Entrée")}
        >
          <option>Entrée</option>
          <option>Sortie</option>
        </select>
      </div>
      <Button onClick={() => void go()} disabled={!leaseId}>
        <FileDown />
        Télécharger le PDF
      </Button>
      <p className="basis-full text-xs text-muted-foreground">
        Le PDF est prérempli (parties, logement, pièces). Imprimez-le, remplissez-le sur place, puis
        déposez l'exemplaire signé sur la ligne de l'état des lieux.
      </p>
      {error && (
        <p role="alert" className="basis-full text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
