import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Company, BusinessRow } from "@/types/btp";
import { companyDocumentContent } from "@/lib/company-documents";
import { documentTotals } from "@/lib/operations";

/** Remplace uniquement ce que la police PDF standard ne sait pas écrire (le € et les accents sont conservés). */
export function pdfSafe(text: string, supported: Set<number>) {
  return Array.from(text.replace(/[  ]/g, " ")).map(ch => supported.has(ch.codePointAt(0) ?? 0) ? ch : "-").join("");
}
/** Coupe aux espaces, jamais au milieu d'un mot (sauf mot plus long qu'une ligne). */
export function wrapText(text: string, width: number, measure: (s: string) => number) {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    if (raw.trim() === "") { out.push(""); continue; }
    let line = "";
    for (const word of raw.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= width) { line = next; continue; }
      if (line) out.push(line);
      let rest = word;
      while (measure(rest) > width) { let n = rest.length; while (n > 1 && measure(rest.slice(0, n)) > width) n--; out.push(rest.slice(0, n)); rest = rest.slice(n); }
      line = rest;
    }
    out.push(line);
  }
  return out;
}
export const eurPdf = (n: number) => `${n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, " ").replace(".", ",")} €`.replace(/(\d) (\d{3},)/, "$1 $2");
const fmtDate = (v: unknown) => { const d = new Date(String(v ?? "")); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("fr-FR"); };

const GREEN = rgb(0.09, 0.275, 0.231), AMBER = rgb(0.949, 0.639, 0.227), INK = rgb(0.13, 0.15, 0.14), MUTED = rgb(0.42, 0.45, 0.43), SOFT = rgb(0.953, 0.949, 0.929), LINE = rgb(0.84, 0.83, 0.80);
const W = 595, H = 842, M = 42, CW = W - M * 2;

type DocLine = { name: string; steps?: string[]; unit?: string; quantity: number; unitPrice: number; vatRate: number; total: number; progress?: number };

export async function buildBusinessPDF(company: Company, row: BusinessRow, label: string, client?: BusinessRow) {
  const content = companyDocumentContent(company, row, label, client);
  const pdf = await PDFDocument.create();
  const font: PDFFont = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ok = new Set(font.getCharacterSet());
  const safe = (s: unknown) => pdfSafe(String(s ?? ""), ok);
  const width = (s: string, size: number, f = font) => f.widthOfTextAtSize(s, size);
  let page: PDFPage = pdf.addPage([W, H]); let y = H - M;
  const FOOT = 92;
  const newPage = () => { page = pdf.addPage([W, H]); y = H - M; };
  const need = (h: number) => { if (y - h < FOOT) newPage(); };
  const text = (s: string, x: number, size = 10, f = font, color = INK) => page.drawText(safe(s), { x, y, size, font: f, color });
  const right = (s: string, xRight: number, size = 10, f = font, color = INK) => { const t = safe(s); page.drawText(t, { x: xRight - width(t, size, f), y, size, font: f, color }); };
  const paragraph = (s: string, size = 9, f = font, color = INK, x = M, w = CW, lead = size + 4) => { for (const l of wrapText(safe(s), w, t => width(t, size, f))) { need(lead); y -= lead; page.drawText(l, { x, y, size, font: f, color }); } };

  // --- En-tête ---
  page.drawRectangle({ x: 0, y: H - 8, width: W, height: 8, color: GREEN });
  y -= 6;
  const logo = (company as { logo_data?: string | null }).logo_data;
  if (logo) {
    try {
      const png = logo.startsWith("data:image/png"), b64 = logo.slice(logo.indexOf(",") + 1);
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const img = png ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
      const k = Math.min(150 / img.width, 50 / img.height), lw = img.width * k, lh = img.height * k;
      page.drawImage(img, { x: M, y: y - lh, width: lw, height: lh });
      y -= lh + 8;
    } catch { /* logo illisible : on garde l'en-tête texte */ }
  }
  y -= 8; text(company.name, M, 17, bold, GREEN);
  const infoLines = [company.address, `SIRET ${company.siret}`, [company.email, company.phone].filter(Boolean).join(" · "), ...(content.header.filter(h => h.startsWith("TVA intracommunautaire")))].filter(Boolean);
  let hy = y;
  for (const l of infoLines) { hy -= 12; page.drawText(safe(l), { x: M, y: hy, size: 9, font, color: MUTED }); }
  const title = label.toUpperCase();
  right(title, W - M, 20, bold, GREEN);
  const numberText = String(row["number"] ?? "");
  const docDate = fmtDate(row["issue_date"] ?? row["created_at"]);
  if (numberText) page.drawText(safe(`N° ${numberText}`), { x: W - M - width(safe(`N° ${numberText}`), 10, bold), y: y - 18, size: 10, font: bold, color: INK });
  if (docDate) page.drawText(safe(`Date : ${docDate}`), { x: W - M - width(safe(`Date : ${docDate}`), 9), y: y - 31, size: 9, font, color: MUTED });
  const dueDate = fmtDate(row["due_date"]);
  if (dueDate && (label === "Facture")) page.drawText(safe(`Échéance : ${dueDate}`), { x: W - M - width(safe(`Échéance : ${dueDate}`), 9), y: y - 43, size: 9, font, color: MUTED });
  y = Math.min(hy, y - 50) - 16;

  // --- Libellé & destinataire ---
  const isLines = !["Courrier LRAR", "Panneau de chantier"].includes(label);
  if (isLines) {
    const boxH = 66; need(boxH + 10);
    page.drawRectangle({ x: M, y: y - boxH, width: CW / 2 - 6, height: boxH, color: SOFT });
    page.drawText("DESTINATAIRE", { x: M + 10, y: y - 15, size: 7.5, font: bold, color: MUTED });
    const cl = client ? [`${client.name} ${String(client["first_name"] ?? "")}`.trim(), String(client["address"] ?? ""), String(client["city"] ?? ""), client["siret"] ? `SIRET ${String(client["siret"])}` : ""].filter(Boolean) : ["—"];
    cl.slice(0, 4).forEach((l, i) => page.drawText(safe(l), { x: M + 10, y: y - 29 - i * 11.5, size: i === 0 ? 10.5 : 9, font: i === 0 ? bold : font, color: INK }));
    page.drawRectangle({ x: M + CW / 2 + 6, y: y - boxH, width: CW / 2 - 6, height: boxH, color: SOFT });
    page.drawText("OBJET", { x: M + CW / 2 + 16, y: y - 15, size: 7.5, font: bold, color: MUTED });
    wrapText(safe(row.name), CW / 2 - 32, t => width(t, 10.5, bold)).slice(0, 3).forEach((l, i) => page.drawText(l, { x: M + CW / 2 + 16, y: y - 29 - i * 13, size: 10.5, font: bold, color: INK }));
    y -= boxH + 20;
  }

  if (!isLines && label === "Panneau de chantier") {
    const notes = String(row["notes"] ?? "");
    const kv: Record<string, string> = {}; const free: string[] = [];
    for (const ln of notes.split(/\r?\n|;/).map(x => x.trim()).filter(Boolean)) { const m = ln.match(/^([^:]{2,40}):\s*(.+)$/); if (m) kv[m[1]!.trim().toLowerCase()] = m[2]!.trim(); else free.push(ln); }
    const pick = (...keys: string[]) => { for (const k of keys) for (const [key, v] of Object.entries(kv)) if (key.startsWith(k)) return v; return ""; };
    const permit = pick("permis", "déclaration", "declaration", "autorisation");
    const sd = fmtDate(row["start_date"]), ed = fmtDate(row["end_date"]);
    const dd = row["start_date"] && row["end_date"] ? Math.round((new Date(String(row["end_date"])).getTime() - new Date(String(row["start_date"])).getTime()) / 86400000) + 1 : 0;
    need(60); page.drawRectangle({ x: M, y: y - 44, width: CW, height: 44, color: GREEN });
    page.drawText("CHANTIER", { x: M + 14, y: y - 29, size: 22, font: bold, color: rgb(1, 1, 1) });
    const code = safe(String(row["code"] ?? "")); page.drawText(code, { x: W - M - 14 - width(code, 11, bold), y: y - 27, size: 11, font: bold, color: AMBER });
    y -= 62;
    const maitre = client ? `${String(client["first_name"] ?? "")} ${client.name}`.trim() : "";
    const sections: [string, [string, string][]][] = [
      ["TRAVAUX", [["Nature des travaux", row.name], ["Adresse du chantier", String(row["address"] ?? "")], ["Début des travaux", sd], ["Fin prévisionnelle", ed + (dd > 0 ? ` (${dd} jour${dd > 1 ? "s" : ""})` : "")], ["Avancement", `${Number(row["progress"] ?? 0)} %`]]],
      ["MAÎTRE D’OUVRAGE", [["Nom", maitre], ["Adresse", [client?.["address"], client?.["city"]].filter(Boolean).join(", ")]]],
      ["ENTREPRISE", [["Raison sociale", company.name], ["SIRET", String(company.siret ?? "")], ["Adresse", String(company.address ?? "")], ["Contact", [company.phone, company.email].filter(Boolean).join(" · ")], ["Assurance décennale", [company.decennale_insurer, company.decennale_policy ? `police n° ${company.decennale_policy}` : ""].filter(Boolean).join(" — ")], ["Qualibat", String(company.qualibat_number ?? "")]]],
      ["AUTORISATION & INTERVENANTS", [["Permis / déclaration", permit], ["Date du permis", pick("date")], ["Superficie du terrain", pick("terrain", "superficie")], ["Mairie (dossier consultable)", pick("mairie")], ["Architecte / maître d’œuvre", pick("architecte", "maître d", "maitre d")], ["Surface / hauteur", [pick("surface"), pick("hauteur")].filter(Boolean).join(" · ")], ["Coordonnateur SPS", pick("coordonnateur", "sps")], ["Autres intervenants", pick("intervenant", "sous-traitant")]]],
    ];
    for (const [title, rows] of sections) {
      const shown = rows.filter(([, v]) => String(v ?? "").trim() !== "");
      if (!shown.length) continue;
      need(24 + shown.length * 17); text(title, M, 8, bold, MUTED); y -= 6; page.drawLine({ start: { x: M, y }, end: { x: M + CW, y }, thickness: 0.6, color: AMBER }); y -= 14;
      for (const [k, v] of shown) { const ls = wrapText(safe(v), CW - 170, t => width(t, 10.5, bold)); need(ls.length * 14 + 4); page.drawText(safe(k), { x: M, y, size: 9.5, font, color: MUTED }); ls.forEach((l, i) => page.drawText(l, { x: M + 160, y: y - i * 14, size: 10.5, font: bold, color: INK })); y -= ls.length * 14 + 3; }
      y -= 10;
    }
    if (permit) { need(40); paragraph("Le dossier d’autorisation est consultable en mairie. Délai de recours : deux mois à compter du premier jour d’une période continue de deux mois d’affichage sur le terrain (art. R600-2 du Code de l’urbanisme). Tout recours doit être notifié à l’autorité qui a délivré l’autorisation et au bénéficiaire (art. R600-1).", 8.5, font, MUTED, M, CW, 11.5); y -= 8; }
    if (free.length) { need(30); text("INFORMATIONS COMPLÉMENTAIRES", M, 8, bold, MUTED); y -= 4; for (const f of free) paragraph(f, 10, font, INK, M, CW, 14); y -= 10; }
    need(54); page.drawRectangle({ x: M, y: y - 40, width: CW, height: 40, color: SOFT });
    page.drawText(safe("Chantier interdit au public · Port des équipements de protection obligatoire"), { x: M + 14, y: y - 18, size: 10, font: bold, color: GREEN });
    page.drawText(safe("Panneau généré par LENK OS : vérifiez les mentions et dimensions exigées pour ce chantier avant affichage."), { x: M + 14, y: y - 31, size: 7.5, font, color: MUTED });
    y -= 50;
  } else if (!isLines) {
    // Courrier / panneau : texte propre, paragraphes aérés.
    const body = content.body.slice(1).filter(l => l !== undefined);
    need(30); y -= 8; text(safe(row.name), M, 13, bold, GREEN); y -= 6;
    for (const l of body) { if (l === "") { y -= 6; continue; } paragraph(l, 10.5, font, INK, M, CW, 15); y -= 3; }
  } else {
    // --- Lignes ---
    const stored = Array.isArray(row["lines"]) ? row["lines"] : [];
    const synthetic = stored.length === 0 && Number(row["total_ht"] ?? 0) !== 0;
    const raw = synthetic ? [{ name: row.name, quantity: 1, unitPrice: Number(row["total_ht"]), progress: 100, vatRate: Number(row["tva_rate"] ?? 0) }] : stored;
    const franchise = content.body.some(l => /293 ?B/i.test(l)) || (company.tva_regime === "franchise" && !row["tax_mention"]);
    const isCredit = label === "Avoir";
    const lines: DocLine[] = raw.map(l => { const v = typeof l === "object" && l !== null && !Array.isArray(l) ? l as Record<string, unknown> : {}; const q = Number(v["quantity"] ?? 0), pu = Number(v["unitPrice"] ?? 0), pg = Number(v["progress"] ?? 100); return { name: String(v["name"] ?? ""), unit: String(v["unit"] ?? "").trim(), steps: Array.isArray(v["steps"]) ? v["steps"].map(x => String(x).trim()).filter(Boolean) : [], quantity: q, unitPrice: pu, vatRate: franchise ? 0 : Number(v["vatRate"] ?? 0), total: Math.round(q * pu * (label === "Facture" ? pg / 100 : 1) * 100) / 100, progress: pg }; });
    const cols = { name: M + 8, qty: M + CW - 232, pu: M + CW - 150, vat: M + CW - 82, tot: M + CW - 8 };
    const header = () => { need(24); page.drawRectangle({ x: M, y: y - 20, width: CW, height: 20, color: GREEN }); const ty = y - 14; page.drawText("DÉSIGNATION", { x: cols.name, y: ty, size: 8, font: bold, color: rgb(1, 1, 1) }); page.drawText("QTÉ", { x: cols.qty, y: ty, size: 8, font: bold, color: rgb(1, 1, 1) }); page.drawText("PU HT", { x: cols.pu, y: ty, size: 8, font: bold, color: rgb(1, 1, 1) }); page.drawText("TVA", { x: cols.vat, y: ty, size: 8, font: bold, color: rgb(1, 1, 1) }); const t = "TOTAL HT"; page.drawText(t, { x: cols.tot - width(t, 8, bold), y: ty, size: 8, font: bold, color: rgb(1, 1, 1) }); y -= 20; };
    header();
    lines.forEach((l, i) => {
      const nameLines = wrapText(safe(l.name + (label === "Facture" && (l.progress ?? 100) < 100 ? ` (avancement ${l.progress} %)` : "")), cols.qty - cols.name - 12, t => width(t, 9.5));
      const detail = (label === "Devis" || label === "Avenant") && l.steps?.length ? wrapText(safe(`Détail : ${l.steps.map((x, n) => `${n + 1}. ${x}`).join(" ; ")}`), cols.qty - cols.name - 12, t => width(t, 8)) : [];
      const rowH = Math.max(22, nameLines.length * 12 + detail.length * 10 + 10);
      if (y - rowH < FOOT) { newPage(); header(); }
      if (i % 2 === 1) page.drawRectangle({ x: M, y: y - rowH, width: CW, height: rowH, color: SOFT });
      nameLines.forEach((t, k) => page.drawText(t, { x: cols.name, y: y - 14 - k * 12, size: 9.5, font, color: INK }));
      detail.forEach((t, k) => page.drawText(t, { x: cols.name, y: y - 14 - nameLines.length * 12 + 2 - k * 10, size: 8, font, color: MUTED }));
      const ty = y - 14;
      page.drawText(safe(`${String(l.quantity).replace(".", ",")}${l.unit ? " " + l.unit : ""}`), { x: cols.qty, y: ty, size: 9.5, font, color: INK });
      page.drawText(safe(eurPdf(l.unitPrice)), { x: cols.pu, y: ty, size: 9.5, font, color: INK });
      page.drawText(safe(`${String(l.vatRate).replace(".", ",")} %`), { x: cols.vat, y: ty, size: 9.5, font, color: INK });
      const tt = safe(eurPdf(isCredit ? l.quantity * l.unitPrice : l.total)); page.drawText(tt, { x: cols.tot - width(tt, 9.5, bold), y: ty, size: 9.5, font: bold, color: INK });
      y -= rowH;
    });
    page.drawLine({ start: { x: M, y }, end: { x: M + CW, y }, thickness: 0.8, color: LINE });
    y -= 18;

    // --- Totaux ---
    let totals: { label: string; value: string; strong?: boolean }[] = [];
    if (isCredit) {
      totals = [{ label: "Total HT", value: eurPdf(Number(row["total_ht"] ?? 0)) }, ...(franchise ? [] : [{ label: "TVA", value: eurPdf(Number(row["vat_amount"] ?? 0)) }]), { label: "Avoir TTC", value: eurPdf(Number(row["total_ttc"] ?? row["total_ht"] ?? 0)), strong: true }];
    } else if (synthetic && label === "Facture" && row["issue_date"] && row["payable_ttc"] != null) {
      totals = [{ label: "Total HT", value: eurPdf(Number(row["total_ht"] ?? 0)) }];
      if (!franchise) { totals.push({ label: "TVA", value: eurPdf(Number(row["vat_amount"] ?? 0)) }, { label: "Total TTC", value: eurPdf(Number(row["total_ttc"] ?? 0)) }); }
      totals.push({ label: "Net à payer", value: eurPdf(Number(row["payable_ttc"] ?? 0)), strong: true });
    } else {
      const tv = documentTotals(lines.map(l => ({ name: l.name, quantity: l.quantity, unitPrice: l.unitPrice, vatRate: l.vatRate, progress: label === "Facture" ? l.progress ?? 100 : 100, previousProgress: 0 })), label === "Facture" ? Number(row["retention_rate"] ?? company.retention_rate ?? 0) : 0, label === "Facture" ? Number(row["prorata_rate"] ?? 0) : 0, label === "Facture" ? Number(row["advance_ht"] ?? 0) : 0);
      totals = [{ label: "Total HT", value: eurPdf(Number(row["total_ht"] ?? tv.monthHT)) }];
      if (!franchise) { for (const v of tv.vat) totals.push({ label: `TVA ${String(v.rate).replace(".", ",")} % (base ${eurPdf(v.base)})`, value: eurPdf(v.amount) }); totals.push({ label: "Total TTC", value: eurPdf(tv.grossTTC), strong: !(tv.retentionTTC || tv.prorataTTC) }); }
      if (label === "Facture") { if (tv.retentionTTC) totals.push({ label: `Retenue de garantie ${String(row["retention_rate"] ?? 0)} %`, value: `- ${eurPdf(tv.retentionTTC)}` }); if (tv.prorataTTC) totals.push({ label: "Compte prorata", value: `- ${eurPdf(tv.prorataTTC)}` }); if (Number(row["advance_ht"] ?? 0)) totals.push({ label: "Acomptes déjà réglés", value: `- ${eurPdf(Number(row["advance_ht"]))}` }); totals.push({ label: "Net à payer", value: eurPdf(tv.payableTTC), strong: true }); }
      else if (franchise) totals[0] = { ...totals[0]!, strong: true };
    }
    const bx = M + CW - 250; need(totals.length * 18 + 16);
    for (const t of totals) {
      if (t.strong) { page.drawRectangle({ x: bx - 8, y: y - 6, width: 258, height: 22, color: GREEN }); page.drawText(safe(t.label), { x: bx, y: y, size: 11, font: bold, color: rgb(1, 1, 1) }); const v = safe(t.value); page.drawText(v, { x: M + CW - 8 - width(v, 11, bold), y, size: 11, font: bold, color: rgb(1, 1, 1) }); y -= 24; }
      else { page.drawText(safe(t.label), { x: bx, y, size: 9.5, font, color: MUTED }); const v = safe(t.value); page.drawText(v, { x: M + CW - 8 - width(v, 9.5, bold), y, size: 9.5, font: bold, color: INK }); y -= 17; }
    }
    y -= 8;

    // --- Règlement (factures) ---
    if (label === "Facture" || label === "Avoir") {
      const pay = [label === "Facture" && dueDate ? `Échéance de paiement : ${dueDate}` : "", label === "Facture" ? "Mode de règlement : virement bancaire" : "Avoir à déduire de votre prochain règlement ou remboursé sur demande.", company.bank_name ? `Banque : ${company.bank_name}` : "", company.iban ? `IBAN : ${company.iban}` : "", company.bic ? `BIC : ${company.bic}` : "", label === "Facture" ? `Référence à rappeler : ${String(row["number"] ?? "")}` : ""].filter(Boolean);
      need(24 + pay.length * 12); text("RÈGLEMENT", M, 7.5, bold, MUTED); y -= 3; for (const l of pay) paragraph(l, 9, font, INK, M, CW, 12); y -= 12;
    }
    // --- Mentions ---
    const mentions = content.body.filter(l => /^(TVA non applicable|Pénalités|Indemnité|Délai de règlement|Autoliquidation|Mention TVA : .+)/.test(l) && !/^Mention TVA : $/.test(l)).map(l => l.replace(/^Mention TVA : /, ""));
    if (mentions.length) { need(30); y -= 4; text("MENTIONS LÉGALES", M, 7.5, bold, MUTED); y -= 3; for (const m of mentions) paragraph(m, 8.5, font, INK, M, CW, 11.5); y -= 14; }
    if (row["notes"] && String(row["notes"]).trim()) { need(30); text("NOTES", M, 7.5, bold, MUTED); y -= 3; paragraph(String(row["notes"]), 9, font, INK, M, CW, 12); y -= 14; }
    // --- Signature (devis, avenants) ---
    if (label === "Devis" || label === "Avenant") {
      need(100); y -= 6;
      page.drawRectangle({ x: M, y: y - 82, width: CW, height: 82, borderColor: LINE, borderWidth: 1 });
      page.drawText("Bon pour accord", { x: M + 12, y: y - 18, size: 10, font: bold, color: GREEN });
      page.drawText(safe("Date et signature du client, précédées de la mention « Bon pour accord » :"), { x: M + 12, y: y - 32, size: 8.5, font, color: MUTED });
      page.drawText("Devis valable 30 jours à compter de sa date d’émission.", { x: M + 12, y: y - 72, size: 8, font, color: MUTED });
      y -= 90;
    }
  }

  // --- Pied de page sur chaque page ---
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: 82 }, end: { x: W - M, y: 82 }, thickness: 0.6, color: AMBER });
    let fy = 70;
    const footerLines = content.footer.map(raw => raw.split(" | ").filter(seg => seg.trim() !== "" && !/^[^:]{1,40}:\s*$/.test(seg.trim())).join(" | ")).filter(l => l.trim() !== "");
    for (const raw of footerLines) for (const l of wrapText(safe(raw), CW - 50, s => width(s, 7))) { p.drawText(l, { x: M, y: fy, size: 7, font, color: MUTED }); fy -= 9; }
    const pn = `Page ${i + 1}/${pages.length}`; p.drawText(pn, { x: W - M - width(pn, 7), y: 40, size: 7, font, color: MUTED });
  });
  return pdf.save();
}
/** Agrandit la 1re page d'un PDF vers un format précis (en cm), en vectoriel, centrée. */
export async function scalePDFToSize(bytes: Uint8Array, widthCm: number, heightCm: number) {
  const PT = 72 / 2.54, out = await PDFDocument.create();
  const [emb] = await out.embedPdf(bytes, [0]);
  const pw = widthCm * PT, ph = heightCm * PT, k = Math.min(pw / emb!.width, ph / emb!.height);
  const page = out.addPage([pw, ph]);
  page.drawPage(emb!, { x: (pw - emb!.width * k) / 2, y: (ph - emb!.height * k) / 2, width: emb!.width * k, height: emb!.height * k });
  return out.save();
}
export async function downloadBusinessPDF(company: Company, row: BusinessRow, label: string, client?: BusinessRow, sizeCm?: { widthCm: number; heightCm: number }) {
  let bytes = await buildBusinessPDF(company, row, label, client);
  if (sizeCm && (sizeCm.widthCm > 22 || sizeCm.heightCm > 30)) bytes = await scalePDFToSize(bytes, sizeCm.widthCm, sizeCm.heightCm);
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url; a.download = `${label}-${String(row["number"] ?? row.id)}.pdf`.replace(/[^\w.-]+/g, "_");
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Certificat de preuve d'une signature électronique de devis (PDF à conserver avec le devis). */
export async function buildSignatureProofPDF(company: Company, quote: BusinessRow) {
  const proof = (quote["signature_proof"] ?? {}) as Record<string, unknown>;
  const pdf = await PDFDocument.create(), font = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ok = new Set(font.getCharacterSet()), safe = (t: unknown) => pdfSafe(String(t ?? ""), ok), width = (t: string, size: number, f = font) => f.widthOfTextAtSize(t, size);
  const page = pdf.addPage([W, H]); let y = H - M;
  page.drawRectangle({ x: 0, y: H - 8, width: W, height: 8, color: GREEN });
  y -= 24; page.drawText(safe(company.name), { x: M, y, size: 15, font: bold, color: GREEN });
  y -= 30; page.drawText("CERTIFICAT DE SIGNATURE ÉLECTRONIQUE", { x: M, y, size: 16, font: bold, color: INK });
  y -= 16; page.drawText(safe(`Devis ${String(quote["number"] ?? "")} · ${quote.name}`), { x: M, y, size: 11, font, color: MUTED }); y -= 28;
  const when = proof["signedAt"] ? new Date(String(proof["signedAt"])).toLocaleString("fr-FR", { timeZone: "Europe/Paris" }) : "";
  const rows: [string, string][] = [["Signataire", String(proof["signerName"] ?? "")], ["Email vérifié", String(proof["signerEmail"] ?? "")], ["Date et heure (Paris)", when], ["Mention", String(proof["mention"] ?? "Bon pour accord")], ["Montant HT du devis", eurPdf(Number(proof["totalHT"] ?? quote["total_ht"] ?? 0))], ["Méthode", String(proof["method"] ?? "")], ["Adresse IP", String(proof["ip"] ?? "non disponible")], ["Navigateur", String(proof["userAgent"] ?? "non disponible")], ["Empreinte SHA-256 du devis", String(proof["documentSha256"] ?? "")]];
  for (const [k, v] of rows) {
    page.drawText(safe(k), { x: M, y, size: 8.5, font, color: MUTED }); y -= 13;
    for (const l of wrapText(safe(v || "—"), CW, t => width(t, 10, bold))) { page.drawText(l, { x: M, y, size: 10, font: bold, color: INK }); y -= 13; }
    y -= 8;
  }
  y -= 6;
  for (const l of wrapText(safe("Ce certificat atteste qu'un code à usage unique a été envoyé à l'adresse email du signataire et saisi pour valider sa signature. L'empreinte permet de vérifier que le contenu du devis n'a pas été modifié depuis la signature. Il s'agit d'une signature électronique simple au sens du règlement eIDAS."), CW, t => width(t, 8.5))) { page.drawText(l, { x: M, y, size: 8.5, font, color: MUTED }); y -= 11; }
  return pdf.save();
}
export async function downloadSignatureProofPDF(company: Company, quote: BusinessRow) {
  const bytes = await buildSignatureProofPDF(company, quote);
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
  const a = document.createElement("a"); a.href = url; a.download = `Preuve-signature-${String(quote["number"] ?? quote.id)}.pdf`.replace(/[^\w.-]+/g, "_");
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
