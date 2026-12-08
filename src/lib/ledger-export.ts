import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { MODE_LABEL, netTotal, quarterly, signed, type LedgerEntry, type LedgerKind } from "./ledger";
import { eurPdf, pdfSafe } from "./documents";

export type LedgerMeta = { company: string; siret: string; ok: boolean; brokenSeq: number | null; count: number; lastHash: string; recettesLabel?: string };

/** PDF paysage du livre des recettes ou du registre des achats : écritures, annulations, totaux et empreinte de la chaîne. */
export async function buildLedgerPDF(entries: LedgerEntry[], kind: LedgerKind, year: number, meta: LedgerMeta) {
  const rows = entries.filter((e) => e.kind === kind);
  const title = `${kind === "recette" ? meta.recettesLabel ?? "Livre des recettes" : "Registre des achats"} ${year}`;
  const pdf = await PDFDocument.create();
  const font: PDFFont = await pdf.embedFont(StandardFonts.Helvetica), bold: PDFFont = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ok = new Set(font.getCharacterSet());
  const safe = (t: unknown) => pdfSafe(String(t ?? ""), ok);
  const W = 842, H = 595, M = 36, ROW = 14, black = rgb(0.1, 0.1, 0.1), grey = rgb(0.45, 0.45, 0.45), red = rgb(0.75, 0.1, 0.1);
  const cols = [{ k: "N°", w: 30 }, { k: "Date", w: 52 }, { k: "Libellé", w: 190 }, { k: "Tiers", w: 110 }, { k: "Mode", w: 52 }, { k: "Référence", w: 70 }, { k: "Catégorie", w: 110 }, { k: "Montant TTC", w: 78, r: true }, { k: "Empreinte", w: 60 }];
  const fit = (text: string, max: number, f: PDFFont, size: number) => {
    let t = safe(text);
    if (f.widthOfTextAtSize(t, size) <= max) return t;
    while (t.length > 1 && f.widthOfTextAtSize(`${t}…`, size) > max) t = t.slice(0, -1);
    return `${t}…`;
  };
  const pages: PDFPage[] = [];
  let page: PDFPage, y = 0;
  const newPage = () => {
    page = pdf.addPage([W, H]); pages.push(page);
    page.drawText(fit(`${title} - ${meta.company}${meta.siret ? ` - SIRET ${meta.siret}` : ""}`, W - 2 * M, bold, 12), { x: M, y: H - M, size: 12, font: bold, color: black });
    y = H - M - 22;
    let x = M;
    for (const c of cols) { const tx = c.r ? x + c.w - bold.widthOfTextAtSize(c.k, 8) : x; page.drawText(c.k, { x: tx, y, size: 8, font: bold, color: grey }); x += c.w; }
    page.drawLine({ start: { x: M, y: y - 3 }, end: { x: W - M, y: y - 3 }, thickness: 0.6, color: grey });
    y -= ROW + 2;
  };
  newPage();
  const cell = (text: string, x: number, w: number, f: PDFFont, color = black, right = false) => {
    const t = fit(text, w - 4, f, 8);
    page.drawText(t, { x: right ? x + w - f.widthOfTextAtSize(t, 8) : x, y, size: 8, font: f, color });
  };
  for (const e of rows) {
    if (y < M + 40) newPage();
    const ann = e.entryType === "annulation";
    const vals = [String(e.seq), e.bookedOn.split("-").reverse().join("/"), ann ? `ANNULATION de l'écriture n° ${e.correctionSeq ?? "?"} - ${e.reason}` : e.label + (e.annulledBySeq ? ` [annulée par n° ${e.annulledBySeq}]` : ""), e.counterparty, e.paymentMode ? MODE_LABEL[e.paymentMode] : "", e.reference, ann ? "" : e.post, eurPdf(signed(e)), e.hash.slice(0, 10)];
    let x = M;
    cols.forEach((c, i) => { cell(vals[i]!, x, c.w, font, ann ? red : e.annulledBySeq ? grey : black, !!c.r); x += c.w; });
    y -= ROW;
  }
  if (y < M + 120) newPage();
  y -= 10;
  page!.drawLine({ start: { x: M, y: y + 6 }, end: { x: W - M, y: y + 6 }, thickness: 0.6, color: grey });
  page!.drawText(safe(`Total net ${year} : ${eurPdf(netTotal(rows, kind))}`), { x: M, y: y - 8, size: 11, font: bold, color: black });
  y -= 26;
  const qs = quarterly(rows, year);
  qs.forEach((q, i) => { page.drawText(safe(`T${q.quarter} : ${eurPdf(kind === "recette" ? q.recettes : q.achats)}`), { x: M + i * 130, y, size: 9, font, color: black }); });
  y -= 22;
  page!.drawText(safe(meta.ok ? `Chaîne d'écritures vérifiée : ${meta.count} écritures, aucune rupture.` : `ANOMALIE : la chaîne d'écritures est rompue à partir de l'écriture n° ${meta.brokenSeq ?? "?"}.`), { x: M, y, size: 9, font: bold, color: meta.ok ? black : red });
  y -= 13;
  page!.drawText(safe(`Empreinte de la dernière écriture : ${meta.lastHash}`), { x: M, y, size: 7, font, color: grey });
  y -= 11;
  page!.drawText(safe("Les écritures ne peuvent être ni modifiées ni supprimées ; une erreur se corrige par une annulation motivée, visible ci-dessus. Document généré par LENK OS."), { x: M, y, size: 7, font, color: grey });
  const stamp = safe(`Édité le ${new Date().toLocaleString("fr-FR")}`);
  pages.forEach((p, i) => p.drawText(safe(`${stamp} - page ${i + 1}/${pages.length}`), { x: W - M - 190, y: 20, size: 7, font, color: grey }));
  return pdf.save();
}

export function downloadBlob(data: BlobPart, fileName: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = fileName.replace(/[^\w.-]+/g, "_");
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
