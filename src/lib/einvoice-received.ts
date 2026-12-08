/** Lecture prudente d'une facture fournisseur reçue de B2Brouter : les noms de champs exacts n'étant pas tous documentés, on essaie plusieurs variantes et on signale ce qui reste à vérifier. */
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const pick = (o: Obj, keys: string[]) => { for (const k of keys) if (o[k] !== undefined && o[k] !== null && o[k] !== "") return o[k]; return undefined; };
const num = (v: unknown) => { if (v === undefined || v === null || v === "") return null; const n = typeof v === "number" ? v : Number(String(v).replace(",", ".")); return Number.isFinite(n) ? n : null; };
const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const day = (v: unknown) => { const s = str(v).slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };
const round2 = (n: number) => Math.round(n * 100) / 100;

export type ReceivedLine = { description: string; quantity: number; unit: string; unitPriceHt: number; vatPercent: number };
export type ReceivedInvoice = { providerId: string; number: string; supplier: string; supplierSiren: string; issueDate: string | null; dueDate: string | null; totalHt: number; vat: number; totalTtc: number; currency: string; lines: ReceivedLine[]; needsReview: string | null };

export function parseReceived(raw: unknown): ReceivedInvoice | null {
  const root = obj(raw), o = obj(root["invoice"] ?? raw);
  const id = str(pick(o, ["id"]));
  if (!id) return null;
  const contact = obj(o["contact"]);
  const rawLines = pick(o, ["invoice_lines", "lines", "invoice_lines_attributes"]);
  const lines: ReceivedLine[] = (Array.isArray(rawLines) ? rawLines : []).map((l) => {
    const x = obj(l), taxes = Array.isArray(x["taxes"]) ? x["taxes"] : Array.isArray(x["taxes_attributes"]) ? x["taxes_attributes"] : [];
    return { description: str(pick(x, ["description", "name"])), quantity: num(x["quantity"]) ?? 1, unit: str(x["unit"]), unitPriceHt: num(pick(x, ["price", "unit_price"])) ?? 0, vatPercent: num(obj(taxes[0])["percent"]) ?? 0 };
  }).filter((l) => l.description || l.unitPriceHt);
  const fromLinesHt = round2(lines.reduce((s, l) => s + l.quantity * l.unitPriceHt, 0));
  const fromLinesVat = round2(lines.reduce((s, l) => s + (l.quantity * l.unitPriceHt * l.vatPercent) / 100, 0));
  const reported = num(pick(o, ["total", "total_amount", "amount_with_tax"]));
  const reportedHt = num(pick(o, ["total_without_tax", "net_amount", "taxable_amount", "amount"]));
  const reportedVat = num(pick(o, ["tax_amount", "total_tax", "vat_amount"]));
  let totalHt: number, vat: number, totalTtc: number, review: string | null = null;
  if (lines.length) {
    totalHt = fromLinesHt; vat = fromLinesVat; totalTtc = round2(totalHt + vat);
    if (reported !== null && Math.abs(reported - totalTtc) > 0.05 && Math.abs(reported - totalHt) > 0.05) review = `Le total annoncé (${reported.toFixed(2)} €) diffère du calcul des lignes (${totalTtc.toFixed(2)} € TTC).`;
  } else if (reportedHt !== null && reportedVat !== null) { totalHt = reportedHt; vat = reportedVat; totalTtc = round2(totalHt + vat); }
  else if (reported !== null) { totalTtc = reported; totalHt = reported; vat = 0; review = "Le détail HT / TVA n'est pas fourni : montant repris tel quel, à vérifier."; }
  else { totalHt = 0; vat = 0; totalTtc = 0; review = "Aucun montant lisible dans la facture reçue."; }
  const supplierSiren = str(pick(contact, ["cin_value", "company_id_number"])).replace(/\D/g, "").slice(0, 9);
  return { providerId: id, number: str(pick(o, ["number"])), supplier: str(pick(contact, ["name"])), supplierSiren, issueDate: day(pick(o, ["date", "issue_date"])), dueDate: day(pick(o, ["due_date"])), totalHt, vat, totalTtc, currency: str(pick(o, ["currency"])) || "EUR", lines, needsReview: review };
}
/** Taux de TVA moyen à enregistrer sur la dépense, arrondi au centième. */
export const vatRateOf = (r: Pick<ReceivedInvoice, "totalHt" | "vat">) => (r.totalHt > 0 ? round2((r.vat / r.totalHt) * 100) : 0);
