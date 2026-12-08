import { useState } from "react";
import { FileCheck2, FileDown } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { downloadSentEinvoice } from "@/lib/einvoice.functions";
import { buildTransmissionProof } from "@/lib/einvoice-proof";
import { STATE_LABEL } from "@/lib/einvoice";
import type { BusinessRow, Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Status } from "./ui";

export type EinvoiceSub = { invoice_id: string; state: string; error: string | null; sent_at: string | null; checked_at: string | null; provider_invoice_id: string | null };
const save = (bytes: Uint8Array, type: string, name: string) => { const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type })), a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url); };

/** Historique de facture électronique sur la ligne de la facture : statut, attestation de transmission et PDF tel que transmis. */
export function EinvoiceRowTrace({ company, row, client, sub, sandbox }: { company: Company; row: BusinessRow; client: BusinessRow | undefined; sub: EinvoiceSub | undefined; sandbox: boolean }) {
  const official = useServerFn(downloadSentEinvoice), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  if (!sub) return <span className="text-muted-foreground">—</span>;
  const number = String(row["number"] ?? row.id), safe = number.replace(/[^a-zA-Z0-9_-]/g, "_");
  async function run(fn: () => Promise<void>) { setBusy(true); setErr(""); try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : "Téléchargement impossible"); } finally { setBusy(false); } }
  const failed = sub.state === "error";
  return (
    <div className="flex min-w-[10rem] flex-col gap-1">
      <span className="flex flex-wrap items-center gap-1"><Status tone={failed || sub.state === "refused" ? "danger" : sub.state === "paid" || sub.state === "accepted" ? "success" : "warning"}>{STATE_LABEL[sub.state] ?? sub.state}</Status>
        {sub.sent_at && <span className="text-xs text-muted-foreground">{new Date(sub.sent_at).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</span>}</span>
      {!failed && <span className="flex gap-1">
        <Button size="icon" variant="outline" disabled={busy} aria-label={`Attestation de transmission ${number}`} title="Attestation de transmission" onClick={() => void run(async () => {
          const pdf = await buildTransmissionProof({ companyName: company.name, siret: company.siret, invoiceNumber: number, clientName: client?.name ?? "", totalTtc: Number(row["total_ttc"] ?? 0), platformRef: sub.provider_invoice_id ?? "", sentAt: sub.sent_at, state: sub.state, checkedAt: sub.checked_at, sandbox });
          save(pdf, "application/pdf", `attestation-transmission-${safe}.pdf`);
        })}><FileCheck2 className="h-4 w-4" /></Button>
        <Button size="icon" variant="outline" disabled={busy} aria-label={`PDF transmis ${number}`} title="PDF tel que transmis par la plateforme" onClick={() => void run(async () => {
          const f = await official({ data: { companyId: company.id, invoiceId: row.id, kind: "pdf" } }), bin = atob(f.base64), u = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
          save(u, f.contentType || "application/pdf", `facture-transmise-${safe}.pdf`);
        })}><FileDown className="h-4 w-4" /></Button>
      </span>}
      {err && <span role="alert" className="text-xs text-destructive">{err}</span>}
    </div>
  );
}
