import type { SupabaseClient } from "@supabase/supabase-js";
import { alertFor } from "./einvoice-sync";

/** Relit le statut d'une transmission chez B2Brouter, l'enregistre et lève une alerte dirigeant en cas de refus ou d'erreur. */
export async function syncSubmission(svc: SupabaseClient, s: { company_id: string; invoice_id: string; provider_invoice_id: string; state: string }, invoiceNumber: string) {
  const { getInvoice } = await import("./b2brouter.server");
  const r = await getInvoice(s.provider_invoice_id);
  if (r.state !== s.state || r.error) await svc.from("einvoice_submissions").update({ state: r.state, error: r.error || null, checked_at: new Date().toISOString() }).eq("company_id", s.company_id).eq("invoice_id", s.invoice_id);
  else await svc.from("einvoice_submissions").update({ checked_at: new Date().toISOString() }).eq("company_id", s.company_id).eq("invoice_id", s.invoice_id);
  const alert = alertFor(r.state, invoiceNumber, r.error);
  if (alert) { const { raiseAlert } = await import("./owner-alerts.server"); await raiseAlert(svc, { companyId: s.company_id, kind: "einvoice", refId: s.invoice_id, level: alert.level, title: alert.title, message: alert.message }); }
  return r;
}

/** Récupère les factures fournisseurs reçues par les comptes activés, les range « à valider » dans LENK OS, puis les acquitte chez B2Brouter. */
export async function pullReceived(svc: SupabaseClient) {
  const b2b = await import("./b2brouter.server");
  const { parseReceived } = await import("./einvoice-received");
  const accounts = await svc.from("companies").select("id,b2brouter_account_id").not("b2brouter_account_id", "is", null).limit(1000);
  const active = new Set(((await svc.from("einvoice_consents").select("company_id")).data ?? []).map((r: { company_id: string }) => r.company_id));
  let stored = 0, failed = 0;
  for (const c of (accounts.data ?? []) as { id: string; b2brouter_account_id: string }[]) {
    if (!active.has(c.id)) continue;
    let ids: string[] = [];
    try { ids = await b2b.listReceived(c.b2brouter_account_id); } catch { failed++; continue; }
    for (const id of ids) {
      try {
        const r = parseReceived(await b2b.getReceived(id));
        if (!r) { failed++; continue; }
        // Fichier d'origine conservé chez nous (obligation de conservation) ; un échec de copie n'empêche pas la réception.
        let documentPath: string | null = null, documentName: string | null = null;
        try {
          const f = await b2b.downloadOriginal(id), ext = /pdf/i.test(f.contentType) ? "pdf" : /xml/i.test(f.contentType) ? "xml" : "bin";
          documentName = `facture-${(r.number || id).replace(/[^\w.-]+/g, "_")}.${ext}`; documentPath = `${c.id}/einvoices/${id}.${ext}`;
          const put = await svc.storage.from("company-documents").upload(documentPath, f.bytes, { contentType: f.contentType, upsert: true });
          if (put.error) { documentPath = null; documentName = null; }
        } catch { /* fichier récupérable plus tard */ }
        const up = await svc.from("einvoice_received").upsert({ company_id: c.id, provider_invoice_id: r.providerId, number: r.number, supplier: r.supplier, supplier_siren: r.supplierSiren, issue_date: r.issueDate, due_date: r.dueDate, total_ht: r.totalHt, vat_amount: r.vat, total_ttc: r.totalTtc, currency: r.currency, lines: r.lines, needs_review: r.needsReview, document_path: documentPath, document_name: documentName }, { onConflict: "company_id,provider_invoice_id", ignoreDuplicates: true });
        if (up.error) { failed++; continue; }
        await b2b.ackInvoice(id); stored++;
      } catch { failed++; }
    }
  }
  return { stored, failed };
}
