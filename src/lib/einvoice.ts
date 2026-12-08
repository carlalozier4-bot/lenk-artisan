/** Facture électronique (B2Brouter) : conversion d'une facture LENK OS en facture à transmettre, et contrôles avant envoi. Fonctions pures, testées. */
export type EInvoiceCompany = { name: string; siret: string; tva_number?: string | null; address: string; email: string; tva_regime?: string | null };
export type EInvoiceClient = { id: string; name: string; siret: string; address: string; city: string; email: string; client_type: string };
export type EInvoiceRow = { number: string; original?: { number: string; date: string } | null; name: string; kind: string; status: string; issue_date: string | null; due_date: string | null; total_ht: number; vat_amount: number; total_ttc: number; tva_rate: number };

export const digits = (s: string) => (s ?? "").replace(/\D/g, "");
export const siren = (siret: string) => digits(siret).slice(0, 9);
/** Code postal et ville tirés d'une adresse libre (« 12 rue X 75001 Paris »), ou d'un champ ville séparé. */
export function parseAddress(address: string, city = "") {
  // Le code postal peut se trouver dans l'adresse ou dans le champ ville.
  const inCity = /\b(\d{5})\b/.exec(city), inAddr = /\b(\d{5})\b/.exec(address), postalcode = inCity?.[1] ?? inAddr?.[1] ?? "";
  const cityName = city.replace(/\b\d{5}\b/, "").replace(/\s+/g, " ").trim();
  const afterAddr = inAddr ? address.slice(inAddr.index + 5).replace(/^[\s,;-]+/, "").trim() : "";
  const street = (inAddr && !inCity ? address.slice(0, inAddr.index) : inAddr ? address.slice(0, inAddr.index) : address).replace(/[,;\s]+$/, "").trim();
  return { street: street || address.trim(), postalcode, city: cityName || afterAddr, province: postalcode.slice(0, 2) };
}
/** Ce qu'il faut renseigner sur l'entreprise avant d'activer la facture électronique. */
export function companyBlockers(company: EInvoiceCompany): string[] {
  const out: string[] = [];
  if (digits(company.siret).length !== 14) out.push("SIRET de votre entreprise à 14 chiffres requis (Paramètres).");
  if (!parseAddress(company.address).postalcode) out.push("Ajoutez le code postal et la ville dans l'adresse de votre entreprise.");
  if (!company.email.trim()) out.push("E-mail de l'entreprise requis.");
  return out;
}
/** Cohérence entre le régime de TVA de l'entreprise et la facture : une entreprise en franchise n'en facture pas, une entreprise assujettie doit pouvoir justifier une facture sans TVA. */
export function vatConsistency(company: { tva_regime?: string | null | undefined }, inv: Pick<EInvoiceRow, "vat_amount" | "total_ht">): string | null {
  const vat = Math.abs(inv.vat_amount);
  if (company.tva_regime === "franchise" && vat > 0.005) return "Votre entreprise est en franchise en base de TVA (Paramètres) mais la facture comporte de la TVA : corrigez le régime ou la facture.";
  if (company.tva_regime !== "franchise" && vat <= 0.005 && Math.abs(inv.total_ht) > 0) return "Facture sans TVA alors que votre entreprise est assujettie : indiquez une mention d'exonération ou le taux de TVA applicable.";
  return null;
}
/** Raisons pour lesquelles une facture ne peut pas (encore) partir en facture électronique ; liste vide = envoyable. */
export function sendBlockers(company: EInvoiceCompany, client: EInvoiceClient | undefined, inv: EInvoiceRow): string[] {
  const out: string[] = [];
  if (inv.status === "Brouillon") out.push("La facture est encore un brouillon : émettez-la d'abord.");
  if (inv.status === "Annulée") out.push("La facture est annulée.");
  const credit = inv.kind === "Avoir" || inv.total_ht < 0;
  if (credit && !inv.original) out.push("Avoir sans facture d'origine : indiquez la facture qu'il annule ou corrige.");
  if (credit && client?.client_type === "particulier") out.push("Avoir pour un client particulier : non pris en charge pour l'instant.");
  if (!inv.issue_date) out.push("Date d'émission manquante.");
  if (!inv.due_date) out.push("Date d'échéance manquante.");
  if (!(Math.abs(inv.total_ht) > 0)) out.push("Montant HT nul : rien à transmettre.");
  if (digits(company.siret).length !== 14) out.push("SIRET de votre entreprise à 14 chiffres requis (Paramètres).");
  if (!parseAddress(company.address).postalcode) out.push("Ajoutez le code postal et la ville dans l'adresse de votre entreprise.");
  const vatProblem = vatConsistency(company, inv); if (vatProblem) out.push(vatProblem);
  if (!client) out.push("Client introuvable.");
  else {
    if (client.client_type !== "particulier") {
      if (digits(client.siret).length !== 14) out.push("SIRET du client à 14 chiffres requis.");
      if (!parseAddress(client.address, client.city).postalcode) out.push("Code postal du client manquant dans son adresse.");
    }
  }
  return out;
}
export const accountPayload = (c: EInvoiceCompany) => { const a = parseAddress(c.address); return { account: { country: "fr", cin_scheme: "0002", cin_value: siren(c.siret), name: c.name, address: a.street, city: a.city, postalcode: a.postalcode, province: a.province, email: c.email, ...(c.tva_number ? { tin_scheme: "9957", tin_value: c.tva_number.replace(/\s/g, "") } : {}) } }; };
/** `sandbox` : en bac à sable, le destinataire n'existe pas dans l'annuaire réel ; on lui déclare un canal Peppol et un format français (UBL CIUS FR) pour que l'essai entre professionnels puisse aboutir. */
export const contactPayload = (c: EInvoiceClient, opts: { sandbox?: boolean } = {}) => { const a = parseAddress(c.address, c.city); return { contact: { name: c.name, ...(opts.sandbox ? { transport_type_code: "peppol", document_type_code: "xml.ubl.invoice.frcius.v1" } : {}), country: "FR", cin_scheme: "0009", cin_value: digits(c.siret), pin_scheme: "0225", pin_value: siren(c.siret), address: a.street, city: a.city, postalcode: a.postalcode, email: c.email || undefined, currency: "EUR", language: "fr" } }; };
const round2 = (n: number) => Math.round(n * 100) / 100;
/** Une ligne récapitulative (montant HT de la facture, taux de TVA déduit des montants enregistrés) : les totaux transmis sont exactement ceux de LENK OS. */
export function invoicePayload(inv: EInvoiceRow, contactId: string, mention = "", opts: { simplifiedFor?: string; sendAfterImport?: boolean } = {}) {
  const credit = inv.kind === "Avoir" || inv.total_ht < 0, ht = Math.abs(inv.total_ht), vat = Math.abs(inv.vat_amount);
  const rate = ht > 0 ? round2((vat / ht) * 100) : inv.tva_rate;
  const line = [{ description: inv.name || `Facture ${inv.number}`, quantity: 1, unit: 1, price: round2(ht), taxes_attributes: [{ name: "TVA", category: rate > 0 ? "S" : "E", percent: rate }] }];
  const common = { number: inv.number, date: inv.issue_date, currency: "EUR", language: "fr", ...(mention ? { extra_info: mention } : {}), invoice_lines_attributes: line, ...(credit ? { is_credit_note: true, ...(inv.original ? { invoice_references: [{ reference_type: "amend", number: inv.original.number, date: inv.original.date, reason: "Avoir", correction_method: "01" }] } : {}) } : {}) };
  // Client particulier : facture simplifiée, déclarée par la plateforme à l'administration (e-reporting), sans fiche contact professionnelle.
  if (opts.simplifiedFor !== undefined) return { send_after_import: opts.sendAfterImport ?? true, invoice: { type: "IssuedSimplifiedInvoice", ...common, contact: { name: opts.simplifiedFor || "Client particulier", country: "fr" } } };
  return { send_after_import: opts.sendAfterImport ?? true, invoice: { type: "IssuedInvoice", ...common, due_date: inv.due_date, contact_id: Number.isNaN(Number(contactId)) ? contactId : Number(contactId) } };
}
export const STATE_LABEL: Record<string, string> = { new: "Émise par la plateforme", pending: "Émise par la plateforme", issued: "Émise par la plateforme", sent: "Émise par la plateforme", registered: "Reçue par le destinataire", accepted: "Acceptée", paid: "Payée", refused: "Refusée", error: "Erreur", closed: "Clôturée" };

export const ENTERPRISE_SIZES = ["micro", "pme", "eti", "ge"] as const;
export const OPERATION_TYPES = ["services", "goods", "mixed"] as const;
/** Date du jour à Paris (AAAA-MM-JJ) et lendemain : l'inscription à l'annuaire est publiée dans la nuit. */
export const parisDay = (offsetDays = 0, now = new Date()): string => { const d = new Date(now.getTime() + offsetDays * 86_400_000); return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(d); };
/** Corps de l'activation DGFiP (taille, NAF, nature des opérations, e-mail, début demain). */
export const dgfipPayload = (o: { enterpriseSize: (typeof ENTERPRISE_SIZES)[number]; nafCode: string; typeOperation: (typeof OPERATION_TYPES)[number]; email: string }, now = new Date()) =>
  ({ tax_report_setting: { code: "dgfip", enabled: true, start_date: parisDay(1, now), type_operation: o.typeOperation, email: o.email, enterprise_size: o.enterpriseSize, naf_code: o.nafCode } });
