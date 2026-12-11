import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { eurPdf, pdfSafe, wrapText } from "@/lib/documents";
import { DEFAULT_ART_SETTINGS, type ArtRow, type ArtSettings } from "@/lib/artisan";

/**
 * Facture d'une commande (PDF), d'après l'onglet « Facture » du classeur : en-tête de la marque, cliente,
 * ligne de vente, remise, port, total TTC et mention de TVA de la micro-entreprise.
 * Utilisable côté navigateur (téléchargement) comme côté serveur (pièce jointe de l'e-mail).
 */
const SAGE = rgb(0.23, 0.33, 0.27),
  INK = rgb(0.11, 0.12, 0.13),
  MUTED = rgb(0.38, 0.4, 0.42),
  LINE = rgb(0.86, 0.87, 0.85),
  SOFT = rgb(0.96, 0.95, 0.92);
const W = 595,
  H = 842,
  M = 48,
  CW = W - M * 2;
const n = (v: unknown) => Number(v ?? 0) || 0;
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const d = (v: unknown) =>
  s(v)
    ? new Date(`${s(v).slice(0, 10)}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })
    : "";

export type InvoiceCompany = {
  name: string;
  address?: string | null;
  siret?: string | null;
  email?: string | null;
  phone?: string | null;
  owner_name?: string | null;
};

export type OrderLine = {
  product_id: string | null;
  label: string;
  quantity: number;
  unit_price: number;
};

/** Lignes en plus d'une commande (colonne `lines`), nettoyées. */
export function orderLines(order: ArtRow): OrderLine[] {
  const raw = (order as { lines?: unknown }).lines;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((l): l is Record<string, unknown> => !!l && typeof l === "object")
    .map((l) => ({
      product_id: typeof l["product_id"] === "string" ? l["product_id"] : null,
      label: String(l["label"] ?? "Article"),
      quantity: Math.max(0, Number(l["quantity"] ?? 1) || 0),
      unit_price: Math.max(0, Number(l["unit_price"] ?? 0) || 0),
    }));
}

export async function buildArtInvoicePdf(input: {
  company: InvoiceCompany;
  settings?: ArtSettings | undefined;
  order: ArtRow;
  product?: ArtRow | undefined;
  customer?: ArtRow | undefined;
}): Promise<Uint8Array> {
  const { company, order, product, customer } = input;
  const set = input.settings ?? DEFAULT_ART_SETTINGS;
  if (!order.invoice_number)
    throw new Error("Cette commande n'est pas encore payée : pas de facture.");
  const pdf = await PDFDocument.create();
  const font: PDFFont = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold),
    italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const ok = new Set(font.getCharacterSet());
  const safe = (t: unknown) => pdfSafe(s(t), ok);
  const page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;
  const text = (t: unknown, x: number, size = 9, f = font, color = INK) =>
    page.drawText(safe(t), { x, y, size, font: f, color });
  const right = (t: unknown, xr: number, size = 9, f = font, color = INK) => {
    const v = safe(t);
    page.drawText(v, { x: xr - f.widthOfTextAtSize(v, size), y, size, font: f, color });
  };
  const para = (t: string, size = 8, color = MUTED, f = font) => {
    for (const l of wrapText(safe(t), CW, (x) => f.widthOfTextAtSize(x, size))) {
      page.drawText(l, { x: M, y, size, font: f, color });
      y -= size + 3;
    }
  };

  // En-tête
  text(set.trade_name || company.name, M, 18, bold, SAGE);
  right("FACTURE", W - M, 16, bold);
  y -= 15;
  if (set.tagline) text(set.tagline, M, 8, italic, MUTED);
  right(`N° ${s(order.invoice_number)}`, W - M, 10, bold);
  y -= 12;
  text([company.owner_name, company.address].filter(Boolean).join(" · "), M, 8, font, MUTED);
  right(`Date : ${d(order.paid_on)}`, W - M, 9);
  y -= 11;
  text(
    company.siret ? `SIRET ${s(company.siret)}` : "SIRET en cours d'attribution",
    M,
    8,
    font,
    MUTED,
  );
  right(`Commande ${s(order.ref)} du ${d(order.ordered_on)}`, W - M, 8, font, MUTED);
  y -= 11;
  text([company.email, company.phone].filter(Boolean).join(" · "), M, 8, font, MUTED);
  y -= 28;

  // Cliente
  page.drawRectangle({ x: M, y: y - 52, width: CW / 2, height: 62, color: SOFT });
  y -= 2;
  text("Facturé à", M + 10, 8, bold, MUTED);
  y -= 13;
  text(
    [customer?.first_name, customer?.last_name].filter(Boolean).join(" ") || "Cliente",
    M + 10,
    10,
    bold,
  );
  y -= 12;
  text(s(customer?.address), M + 10, 8);
  y -= 11;
  text(s(customer?.city), M + 10, 8);
  y -= 36;

  // Lignes
  const cols = [M, M + 300, M + 360, M + 430];
  page.drawLine({
    start: { x: M, y: y + 12 },
    end: { x: W - M, y: y + 12 },
    thickness: 0.8,
    color: LINE,
  });
  text("Désignation", cols[0]!, 8, bold, MUTED);
  right("Qté", cols[1]! + 30, 8, bold, MUTED);
  right("Prix unitaire", cols[2]! + 60, 8, bold, MUTED);
  right("Total TTC", W - M, 8, bold, MUTED);
  y -= 8;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: LINE });
  y -= 16;
  const qty = n(order.quantity),
    unit = n(order.unit_price);
  text(s(product?.name) || "Création artisanale", cols[0]!, 10);
  right(String(qty), cols[1]! + 30, 10);
  right(eurPdf(unit), cols[2]! + 60, 10);
  right(eurPdf(unit * qty), W - M, 10);
  // Lignes en plus (accessoires payés avec le coffret, panier) : une ligne chacune.
  const extra = orderLines(order);
  for (const l of extra) {
    y -= 16;
    text(l.label, cols[0]!, 10);
    right(String(l.quantity), cols[1]! + 30, 10);
    right(eurPdf(l.unit_price), cols[2]! + 60, 10);
    right(eurPdf(l.unit_price * l.quantity), W - M, 10);
  }
  if (!extra.length && order.accessories) {
    y -= 12;
    text(`Accessoires : ${s(order.accessories)}`, cols[0]!, 8, font, MUTED);
  }
  y -= 22;
  const line = (label: string, value: number, strong = false) => {
    text(label, cols[2]!, 9, strong ? bold : font);
    right(eurPdf(value), W - M, strong ? 11 : 9, strong ? bold : font);
    y -= strong ? 18 : 14;
  };
  if (n(order.discount)) line("Remise", -n(order.discount));
  if (n(order.shipping_billed)) line("Envoi Mondial Relay", n(order.shipping_billed));
  page.drawLine({
    start: { x: cols[2]!, y: y + 10 },
    end: { x: W - M, y: y + 10 },
    thickness: 0.8,
    color: LINE,
  });
  line("Total TTC", n(order.total_ttc), true);
  text(
    `Payé le ${d(order.paid_on)}${order.payment_method ? ` · ${s(order.payment_method)}` : ""}`,
    cols[2]!,
    8,
    font,
    MUTED,
  );
  y -= 34;

  para(set.vat_mention || "TVA non applicable, art. 293 B du CGI");
  if (set.invoice_footer) {
    y -= 4;
    para(set.invoice_footer);
  }
  y = M + 10;
  page.drawText(safe(`${set.trade_name || company.name} · Merci pour ta commande`), {
    x: M,
    y,
    size: 8,
    font: italic,
    color: MUTED,
  });
  return pdf.save();
}

/** Devis ou facture libre (plusieurs lignes), même mise en page que la facture d'une commande. */
export async function buildArtDocumentPdf(input: {
  company: InvoiceCompany;
  settings?: ArtSettings | undefined;
  doc: ArtRow;
  customer?: ArtRow | undefined;
}): Promise<Uint8Array> {
  const { company, doc, customer } = input;
  const set = input.settings ?? DEFAULT_ART_SETTINGS;
  const isQuote = doc.kind === "Devis";
  if (!isQuote && !doc.ref)
    throw new Error("Émettez d'abord la facture : elle reçoit alors son numéro.");
  const lines = (Array.isArray(doc.lines) ? doc.lines : JSON.parse(String(doc.lines ?? "[]"))) as {
    label: string;
    qty: number;
    unit_price: number;
  }[];
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold),
    italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const ok = new Set(font.getCharacterSet());
  const safe = (t: unknown) => pdfSafe(s(t), ok);
  let page = pdf.addPage([W, H]);
  let y = H - M;
  const text = (t: unknown, x: number, size = 9, f = font, color = INK) =>
    page.drawText(safe(t), { x, y, size, font: f, color });
  const right = (t: unknown, xr: number, size = 9, f = font, color = INK) => {
    const v = safe(t);
    page.drawText(v, { x: xr - f.widthOfTextAtSize(v, size), y, size, font: f, color });
  };
  const para = (t: string, size = 8, color = MUTED, f = font) => {
    for (const l of wrapText(safe(t), CW, (x) => f.widthOfTextAtSize(x, size))) {
      if (y < M + 30) {
        page = pdf.addPage([W, H]);
        y = H - M;
      }
      page.drawText(l, { x: M, y, size, font: f, color });
      y -= size + 3;
    }
  };
  text(set.trade_name || company.name, M, 18, bold, SAGE);
  const isCredit = doc.kind === "Avoir";
  right(isQuote ? "DEVIS" : isCredit ? "AVOIR" : "FACTURE", W - M, 16, bold);
  y -= 15;
  if (set.tagline) text(set.tagline, M, 8, italic, MUTED);
  right(`N° ${s(doc.ref) || "brouillon"}`, W - M, 10, bold);
  y -= 12;
  text(
    [set.maker_name || company.owner_name, set.maker_address || company.address]
      .filter(Boolean)
      .join(" · "),
    M,
    8,
    font,
    MUTED,
  );
  right(`Date : ${d(doc.issued_on)}`, W - M, 9);
  y -= 11;
  text(
    company.siret ? `SIRET ${s(company.siret)}` : "SIRET en cours d'attribution",
    M,
    8,
    font,
    MUTED,
  );
  if (isQuote && doc.valid_until)
    right(`Valable jusqu'au ${d(doc.valid_until)}`, W - M, 8, font, MUTED);
  y -= 11;
  text([company.email, company.phone].filter(Boolean).join(" · "), M, 8, font, MUTED);
  y -= 28;
  page.drawRectangle({ x: M, y: y - 52, width: CW / 2, height: 62, color: SOFT });
  y -= 2;
  text(isQuote ? "Pour" : "Facturé à", M + 10, 8, bold, MUTED);
  y -= 13;
  text(
    [customer?.first_name, customer?.last_name].filter(Boolean).join(" ") || "Cliente",
    M + 10,
    10,
    bold,
  );
  y -= 12;
  text(s(customer?.address), M + 10, 8);
  y -= 11;
  text(s(customer?.city), M + 10, 8);
  y -= 36;
  const cQty = M + 330,
    cUnit = M + 410;
  page.drawLine({
    start: { x: M, y: y + 12 },
    end: { x: W - M, y: y + 12 },
    thickness: 0.8,
    color: LINE,
  });
  text("Désignation", M, 8, bold, MUTED);
  right("Qté", cQty, 8, bold, MUTED);
  right("Prix unitaire", cUnit, 8, bold, MUTED);
  right("Total TTC", W - M, 8, bold, MUTED);
  y -= 8;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: LINE });
  y -= 16;
  for (const l of lines) {
    if (y < M + 120) {
      page = pdf.addPage([W, H]);
      y = H - M;
    }
    const wrapped = wrapText(safe(l.label), 300, (x) => font.widthOfTextAtSize(x, 10));
    text(wrapped[0] ?? "", M, 10);
    right(String(n(l.qty)).replace(".", ","), cQty, 10);
    right(eurPdf(n(l.unit_price)), cUnit, 10);
    right(eurPdf(Math.round(n(l.qty) * n(l.unit_price) * 100) / 100), W - M, 10);
    for (const extra of wrapped.slice(1)) {
      y -= 12;
      text(extra, M, 10);
    }
    y -= 16;
  }
  y -= 6;
  const line = (label: string, value: number, strong = false) => {
    text(label, cQty - 60, 9, strong ? bold : font);
    right(eurPdf(value), W - M, strong ? 11 : 9, strong ? bold : font);
    y -= strong ? 18 : 14;
  };
  if (n(doc.discount)) line("Remise", -n(doc.discount));
  if (n(doc.shipping)) line("Frais de port", n(doc.shipping));
  page.drawLine({
    start: { x: cQty - 60, y: y + 10 },
    end: { x: W - M, y: y + 10 },
    thickness: 0.8,
    color: LINE,
  });
  line(isCredit ? "Total de l'avoir TTC" : "Total TTC", n(doc.total_ttc), true);
  if (isQuote && n(doc.deposit_pct) > 0)
    line(
      `Acompte à la commande (${n(doc.deposit_pct)} %)`,
      Math.round(n(doc.total_ttc) * n(doc.deposit_pct)) / 100,
    );
  if (isCredit && doc.status === "Payée") {
    text(
      `Remboursé le ${d(doc.paid_on)}${doc.payment_method ? ` · ${s(doc.payment_method)}` : ""}`,
      cQty - 60,
      8,
      font,
      MUTED,
    );
    y -= 14;
  }
  if (!isQuote && !isCredit && doc.status === "Payée") {
    text(
      `Payée le ${d(doc.paid_on)}${doc.payment_method ? ` · ${s(doc.payment_method)}` : ""}`,
      cQty - 60,
      8,
      font,
      MUTED,
    );
    y -= 14;
  }
  y -= 20;
  if (isCredit) {
    para(`${s(doc.notes)}${doc.reason ? ` · Motif : ${s(doc.reason)}` : ""}`, 9, INK);
    y -= 4;
  }
  para(set.vat_mention || "TVA non applicable, art. 293 B du CGI");
  if (doc.terms) {
    y -= 4;
    para(s(doc.terms));
  }
  if (isQuote) {
    y -= 4;
    para(
      "Pour accepter ce devis : retournez-le daté et signé avec la mention « Bon pour accord », ou répondez simplement à l'e-mail.",
    );
  }
  if (!isQuote && set.invoice_footer) {
    y -= 4;
    para(set.invoice_footer);
  }
  return pdf.save();
}
