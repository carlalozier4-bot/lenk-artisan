import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, Download, FileText, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { checkFacturx, facturxReportText } from "@/lib/facturx-checks";
import type { BusinessRow, Company } from "@/types/btp";
import { Kpi, Panel, Status } from "./ui";
import { EinvoiceSend } from "./EinvoiceSend";
import { buildBusinessPDF } from "@/lib/documents";
import { downloadSentEinvoice, listEinvoiceSubmissions } from "@/lib/einvoice.functions";
import { buildCiiXml, embedFacturx, fxWarnings, type FxInvoice } from "@/lib/facturx";

export function FacturxReport({ company, invoices, clients, demo = false }: { company: Company; invoices: BusinessRow[]; clients: BusinessRow[]; demo?: boolean }) {
  const [selected, setSelected] = useState(""), [fxBusy, setFxBusy] = useState(false), [fxMsg, setFxMsg] = useState<string[]>([]), [fxErr, setFxErr] = useState("");
  const row = invoices.find(r => r.id === selected) ?? invoices[0];
  const listFn = useServerFn(listEinvoiceSubmissions), officialFn = useServerFn(downloadSentEinvoice);
  const platform = useQuery({ queryKey: ["einvoice", company.id], queryFn: () => listFn({ data: { companyId: company.id } }), enabled: !demo });
  const viaPlatform = Boolean(platform.data?.configured), sub = platform.data?.rows.find(r => r.invoice_id === row?.id);
  const report = useMemo(() => row ? checkFacturx(company, row, clients.find(c => c.id === row["client_id"]), invoices) : undefined, [company, row, clients, invoices]);
  function download() {
    if (!report) return;
    const url = URL.createObjectURL(new Blob([facturxReportText(report)], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `rapport-facturx-${report.number.replace(/[^a-zA-Z0-9_-]/g, "_")}.txt`; a.click(); URL.revokeObjectURL(url);
  }
  async function build() {
    if (!row) throw new Error("Aucune facture."); const cl = clients.find(c => c.id === row["client_id"]);
    if (!cl) throw new Error("Client introuvable.");
    const t = (k: string) => (typeof row[k] === "string" ? (row[k] as string) : ""), n = (k: string) => Number(row[k] ?? 0);
    const inv: FxInvoice = { number: t("number"), name: row.name, issue_date: t("issue_date"), due_date: t("due_date"), total_ht: n("total_ht"), vat_amount: n("vat_amount"), total_ttc: n("total_ttc"), payable_ttc: row["payable_ttc"] == null ? null : n("payable_ttc"), tax_mention: t("tax_mention"), order_reference: t("order_reference"), lines: Array.isArray(row["lines"]) ? (row["lines"] as FxInvoice["lines"]) : [] };
    if (!inv.number || !inv.issue_date || !inv.due_date) throw new Error("Émettez d'abord la facture : numéro et dates requis.");
    const co = { name: company.name, siret: company.siret, tva_number: company.tva_number, address: company.address, email: company.email };
    const ecl = { id: cl.id, name: cl.name, siret: String(cl["siret"] ?? ""), address: String(cl["address"] ?? ""), city: String(cl["city"] ?? ""), email: String(cl["email"] ?? ""), client_type: String(cl["client_type"] ?? "") };
    const { xml, summary } = buildCiiXml(co, ecl, inv), pdf = await buildBusinessPDF(company, row, "Facture", cl), out = await embedFacturx(pdf, xml, `Facture ${inv.number}`);
    return { out, fileName: `facturx-${inv.number.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`, warnings: fxWarnings(co, inv, summary) };
  }
  /** Facture en PDF, en français, telle que LENK OS la produit : c'est la facture lisible du client. */
  async function makePdf() {
    if (!row) throw new Error("Aucune facture."); const cl = clients.find(c => c.id === row["client_id"]);
    if (!cl) throw new Error("Client introuvable.");
    if (!row["number"] || !row["issue_date"]) throw new Error("Émettez d'abord la facture : numéro et date requis.");
    const pdf = await buildBusinessPDF(company, row, "Facture", cl); let bin = ""; for (let i = 0; i < pdf.length; i += 0x8000) bin += String.fromCharCode(...pdf.subarray(i, i + 0x8000));
    return { base64: btoa(bin), fileName: `facture-${String(row["number"]).replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf` };
  }
  async function makeFacturx() {
    const f = await build(); let bin = ""; for (let i = 0; i < f.out.length; i += 0x8000) bin += String.fromCharCode(...f.out.subarray(i, i + 0x8000));
    return { base64: btoa(bin), fileName: f.fileName };
  }
  async function generate() {
    setFxBusy(true); setFxErr(""); setFxMsg([]);
    try {
      if (viaPlatform) {
        // Facture déjà transmise : on télécharge le PDF tel que la plateforme l'a transmis (dernière version) ; sinon le PDF de LENK OS.
        const f = row && sub && sub.state !== "error" ? { ...(await officialFn({ data: { companyId: company.id, invoiceId: row.id, kind: "pdf" } })), fileName: `facture-${String(row["number"] || row.id).replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf` } : await makePdf(), bin = atob(f.base64), u = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
        const a = document.createElement("a"), url = URL.createObjectURL(new Blob([u], { type: "application/pdf" })); a.href = url; a.download = f.fileName; a.click(); URL.revokeObjectURL(url);
        return;
      }
      const f = await build(), a = document.createElement("a"), url = URL.createObjectURL(new Blob([f.out as BlobPart], { type: "application/pdf" })); a.href = url; a.download = f.fileName; a.click(); URL.revokeObjectURL(url);
      setFxMsg(f.warnings);
    } catch (e) { setFxErr(e instanceof Error ? e.message : "Génération impossible"); } finally { setFxBusy(false); }
  }
  return <Panel title={viaPlatform ? "Contrôle des données avant facture électronique" : "Pré-contrôle Factur-X (non certifié)"} subtitle={demo ? "Données fictives · démonstration en lecture seule" : "Contrôles automatiques sur les données enregistrées"}>
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-end gap-3"><div className="min-w-0 basis-full sm:flex-1 sm:basis-auto"><label className="mb-1 block text-sm font-medium" htmlFor={demo ? "demo-facturx" : "facturx-selection"}>Facture à contrôler</label><select id={demo ? "demo-facturx" : "facturx-selection"} className="native-select w-full" value={row?.id ?? ""} onChange={e => setSelected(e.target.value)}>{invoices.length === 0 && <option value="">Aucune facture</option>}{invoices.map(r => <option key={r.id} value={r.id}>{String(r["number"] || r.name)}</option>)}</select></div><Button variant="outline" onClick={download} disabled={!report || demo}><Download className="h-4 w-4"/>Télécharger le rapport</Button><Button onClick={() => void generate()} disabled={!row || demo || fxBusy}><FileText className="h-4 w-4"/>{fxBusy ? "Préparation…" : viaPlatform ? "Télécharger la facture (PDF)" : "Générer la facture Factur-X"}</Button></div>
      {fxErr && <p role="alert" className="text-sm text-destructive">{fxErr}</p>}
      {fxMsg.length > 0 && <ul className="list-disc pl-5 text-sm text-warning" role="status">{fxMsg.map(m => <li key={m}>{m}</li>)}</ul>}
      {!report ? <p className="text-sm text-muted-foreground">Aucune facture disponible pour cette entreprise.</p> : <>
        <div className="grid gap-3 sm:grid-cols-3"><Kpi label="Contrôles de données réussis" value={String(report.checks.filter(c => c.state === "passed").length)} tone="success"/><Kpi label="Éléments à corriger" value={String(report.errors)} tone={report.errors ? "danger" : "success"}/><Kpi label="Éléments non vérifiés" value={String(report.pending)} tone="warning"/></div>
        {!demo && row && <EinvoiceSend company={company} invoice={row} client={clients.find(c => c.id === row["client_id"])} makeFacturx={makeFacturx} makePdf={makePdf} />}
        {viaPlatform
          ? <p className="flex items-start gap-2 text-sm text-muted-foreground"><ShieldCheck className="h-5 w-5 shrink-0 text-success"/>Votre plateforme agréée (B2Brouter) produit et transmet le fichier officiel. Les contrôles ci-dessous portent sur vos données avant l’envoi.</p>
          : <p className="flex items-start gap-2 text-sm text-warning"><ShieldCheck className="h-5 w-5 shrink-0"/>Factur-X non certifié : les contrôles de données ne valident pas le PDF/A-3 ni le XML final.</p>}
        <details className="group rounded-lg border bg-muted/20">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
            <span>Détail des contrôles ({report.checks.length}) · de l’identité de l’émetteur à la transmission</span>
            <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="border-t p-2">
        <ul className="divide-y rounded-lg border">{report.checks.map(c => <li key={c.id}>
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 flex-1 text-sm font-medium">{c.label}</span>
              <Status tone={c.state === "passed" ? "success" : c.state === "failed" ? "danger" : "warning"}>{c.state === "passed" ? "Vérifié" : c.state === "failed" ? "À corriger" : "Non vérifié"}</Status>
              <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <p className="border-t bg-muted/30 px-3 py-2 text-xs text-muted-foreground">{c.detail}</p>
          </details>
        </li>)}</ul>
          </div>
        </details>
        <p className="text-xs text-muted-foreground">Contrôlé le {new Date(report.checkedAt).toLocaleString("fr-FR")} {viaPlatform ? "· Le fichier officiel est celui de la plateforme agréée." : "· Aucun fichier final ni justificatif de certification analysé."}</p>
      </>}
    </div>
  </Panel>;
}